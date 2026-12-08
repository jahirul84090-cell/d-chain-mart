import NextAuth from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import CredentialsProvider from "next-auth/providers/credentials";
import { PrismaAdapter } from "@next-auth/prisma-adapter";
import { prisma } from "./prisma";
import bcrypt from "bcryptjs";
import { EMAIL_RE, normalizeEmail } from "./otp";
import { getClientIp, rateLimit, resetRateLimit } from "./rate-limit";
import { consumeBackupCode, decryptSecret, verifyTotp } from "./twoFactor";
import { STAFF_ROLES } from "./roles";

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
// Staff sessions are forced to re-authenticate after this long, regardless
// of the 30-day session.maxAge below (which is what customers actually get).
const ADMIN_SESSION_MS = 12 * 60 * 60 * 1000;
// bcrypt hash of a random string; compared against when the account does not
// exist so the timing matches a real password check. Exported so the
// login-step1 pre-check (which needs the same password comparison before a
// 2FA code can be asked for) stays byte-for-byte identical to this one.
export const DUMMY_HASH = "$2b$12$3DvSeDSoVCJGE4ixaA9kiusPLKRu.Mzsr7JsVCTIzfoqH0ZbonN6y";

if (!prisma) {
  throw new Error("Prisma client is not initialized");
}

if (!process.env.NEXTAUTH_SECRET && process.env.NODE_ENV === "production") {
  console.error("NEXTAUTH_SECRET is not set. Sessions cannot be signed securely.");
}

export const authOptions = {
  adapter: PrismaAdapter(prisma),
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      authorization: {
        params: {
          prompt: "consent",
          access_type: "offline",
          response_type: "code",
        },
      },
    }),
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        // Only ever sent/checked for accounts with 2FA on (see below).
        totpCode: { label: "Verification code", type: "text" },
      },
      async authorize(credentials, req) {
        const email = normalizeEmail(credentials?.email);
        const password = String(credentials?.password ?? "");

        if (!email || !password) {
          throw new Error("Email and password are required");
        }

        if (!EMAIL_RE.test(email)) {
          throw new Error("Invalid email format");
        }

        // Slow down password guessing: per IP and per account.
        const ip = getClientIp(req?.headers);
        const ipLimit = rateLimit(`login-ip:${ip}`, { limit: 30, windowMs: LOGIN_WINDOW_MS });
        const accountLimit = rateLimit(`login:${email}`, { limit: 8, windowMs: LOGIN_WINDOW_MS });
        if (!ipLimit.ok || !accountLimit.ok) {
          throw new Error("Too many sign-in attempts. Please try again in 15 minutes.");
        }

        const user = await prisma.user.findUnique({ where: { email } });

        // One message for "no such account", "Google-only account" and
        // "wrong password", so sign-in cannot be used to list customers.
        // The dummy hash keeps the response time the same in every case.
        const passwordOk = await bcrypt.compare(password, user?.password || DUMMY_HASH);
        if (!user || !user.password || !passwordOk) {
          throw new Error("Incorrect email or password.");
        }

        if (user.isBlocked) {
          throw new Error("This account has been suspended. Please contact support.");
        }

        if (!user.emailVerified) {
          throw new Error(
            "Email not verified. Please check your email for the OTP or resend it at the verification page."
          );
        }

        // Second factor for accounts that turned it on (admin/super admin
        // accounts, in practice — see the Security page in the dashboard).
        // The password check above has already passed at this point, so a
        // wrong code here still counts against the same login rate limit —
        // knowing the password is not enough to brute-force the code.
        if (user.twoFactorEnabled) {
          const totpCode = String(credentials?.totpCode ?? "").trim();
          if (!totpCode) {
            throw new Error("Verification code required.");
          }

          const twoFaLimit = rateLimit(`2fa-login:${email}`, {
            limit: 10,
            windowMs: LOGIN_WINDOW_MS,
          });
          if (!twoFaLimit.ok) {
            throw new Error("Too many verification attempts. Please try again in 15 minutes.");
          }

          const secret = decryptSecret(user.twoFactorSecret);
          const totpOk = verifyTotp(totpCode, secret);
          const backupResult = totpOk
            ? null
            : await consumeBackupCode(user.twoFactorBackupCodes, totpCode);

          if (!totpOk && !backupResult?.ok) {
            throw new Error("Invalid verification code.");
          }

          if (backupResult?.ok) {
            // A backup code only ever works once — write back the list with
            // this one removed before the account is considered signed in.
            await prisma.user.update({
              where: { id: user.id },
              data: { twoFactorBackupCodes: backupResult.remainingJson },
            });
          }

          resetRateLimit(`2fa-login:${email}`);
        }

        resetRateLimit(`login:${email}`);

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          emailVerified: user.emailVerified,
        };
      },
    }),
  ],
  callbacks: {
    async signIn({ user, account, profile }) {
      if (account.provider === "google") {
        try {
          // Only trust addresses Google itself has verified.
          if (profile && profile.email_verified === false) {
            return "/auth/error?error=GoogleSignInFailed";
          }

          const existingUser = await prisma.user.findFirst({
            where: {
              OR: [
                { googleId: account.providerAccountId },
                { email: user.email },
              ],
            },
          });

          if (existingUser?.isBlocked) {
            return "/auth/error?error=AccountSuspended";
          }

          if (!existingUser) {
            const newUser = await prisma.user.create({
              data: {
                googleId: account.providerAccountId,
                email: user.email,
                name: user.name,
                role: "USER",
                emailVerified: true,
              },
            });
            await prisma.account.create({
              data: {
                userId: newUser.id,
                type: "oauth",
                provider: "google",
                providerAccountId: account.providerAccountId,
                access_token: account.access_token,
                expires_at: account.expires_at,
                token_type: account.token_type,
                scope: account.scope,
                id_token: account.id_token,
              },
            });
          } else if (!existingUser.googleId) {
            await prisma.user.update({
              where: { id: existingUser.id },
              data: {
                googleId: account.providerAccountId,
                emailVerified: true,
                // An unverified sign-up may have been made by someone else
                // using this address. Drop its password and pending code so
                // only the Google owner can get in.
                ...(existingUser.emailVerified
                  ? {}
                  : {
                      password: null,
                      otpCode: null,
                      otpExpiresAt: null,
                      otpAttempts: 0,
                      lastSessionInvalidation: new Date(),
                    }),
              },
            });
            const existingAccount = await prisma.account.findUnique({
              where: {
                provider_providerAccountId: {
                  provider: "google",
                  providerAccountId: account.providerAccountId,
                },
              },
            });
            if (!existingAccount) {
              await prisma.account.create({
                data: {
                  userId: existingUser.id,
                  type: "oauth",
                  provider: "google",
                  providerAccountId: account.providerAccountId,
                  access_token: account.access_token,
                  expires_at: account.expires_at,
                  token_type: account.token_type,
                  scope: account.scope,
                  id_token: account.id_token,
                },
              });
            }
          }
          return true;
        } catch (error) {
          console.error("Google sign-in: Error", { message: error.message });
          return `/auth/error?error=GoogleSignInFailed`;
        }
      }
      return true;
    },
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.authAt = Date.now();
      }

      if (token.id) {
        const dbUser = await prisma.user.findUnique({
          where: { id: token.id },
          select: {
            role: true,
            email: true,
            name: true,
            image: true,
            isBlocked: true,
            lastSessionInvalidation: true,
          },
        });

        // Deleted or blocked accounts are signed out on their next request.
        if (!dbUser || dbUser.isBlocked) {
          return null;
        }

        // Sessions created before the last password change are no longer valid.
        if (
          dbUser.lastSessionInvalidation &&
          (token.authAt || 0) < dbUser.lastSessionInvalidation.getTime()
        ) {
          return null;
        }

        // Staff sessions expire much sooner than the 30-day customer session:
        // an admin's login reaches a lot more (orders, customer data,
        // payment settings), so a stolen or left-open session should stop
        // working in hours, not weeks. Signing back in is a few seconds with
        // 2FA already set up.
        if (
          STAFF_ROLES.includes(dbUser.role) &&
          Date.now() - (token.authAt || 0) > ADMIN_SESSION_MS
        ) {
          return null;
        }

        token.role = dbUser.role;
        token.email = dbUser.email;
        token.name = dbUser.name;
        token.image = dbUser.image || "";
      }

      return token;
    },
    async session({ session, token }) {
      if (token) {
        session.user.id = token.id;
        session.user.role = token.role;
        session.image = token.image;
      }
      return session;
    },
  },
  pages: {
    signIn: "/auth/login",
    error: "/auth/error",
  },
  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60,
  },
  secret: process.env.NEXTAUTH_SECRET,
  debug: process.env.NODE_ENV === "development",
};

export default NextAuth(authOptions);
