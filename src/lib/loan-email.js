import { sendMail } from "./mail";
import { escapeHtml } from "./mailer";
import { formatBDT, formatDate } from "./format";
import { SITE_NAME, SITE_URL } from "./site";
import { emailButton, emailLayout } from "./template/layout";

const money = (n) => formatBDT(n);
const row = (label, value) =>
  `<p style="margin:4px 0;"><strong>${label}:</strong> ${value}</p>`;

/**
 * Sends one of the loan notification emails. Never throws: a failed email
 * must not undo the action that triggered it.
 *
 * type: APPLICATION_SUBMITTED | REVIEWING | DOWN_PAYMENT_PENDING | ACTIVE |
 *       REJECTED | CANCELLED | COMPLETED | INSTALLMENT_DUE_SOON |
 *       INSTALLMENT_OVERDUE | INSTALLMENT_RESCHEDULED |
 *       INSTALLMENT_AMOUNT_UPDATED | LATE_FEE_ADDED | LATE_FEE_REMOVED |
 *       INSTALLMENT_WAIVED | INSTALLMENT_RESET
 */
export async function sendLoanEmail({ type, loan, installment }) {
  const userEmail = loan?.user?.email;
  if (!userEmail) return;

  // Everything that comes from a customer or the catalogue is escaped.
  const userName = escapeHtml(loan?.user?.name || loan?.applicantName || "Customer");
  const productName = escapeHtml(loan?.product?.name || "your selected product");
  const loanUrl = `${SITE_URL}/loans/details/${loan.id}`;
  const installmentNo = installment?.installmentNo ? `#${installment.installmentNo}` : "";
  const reason = escapeHtml(loan?.cancelReason || loan?.adminNote || "");

  const data = {
    APPLICATION_SUBMITTED: {
      title: "EMI application received",
      content: `
        <p>Your EMI application for <strong>${productName}</strong> has been received.</p>
        <p>Our team will review it and contact you soon.</p>
      `,
    },

    REVIEWING: {
      title: "EMI application under review",
      content: `
        <p>Your EMI application for <strong>${productName}</strong> is now under review.</p>
        <p>We may contact you if additional information is required.</p>
      `,
    },

    DOWN_PAYMENT_PENDING: {
      title: "EMI approved — down payment required",
      content: `
        <p>Good news! Your EMI application for <strong>${productName}</strong> has been approved.</p>
        ${row("Down payment", money(loan.downPayment))}
        ${row("Monthly installment", money(loan.monthlyEmi))}
        ${row("Plan", `${loan.tenureMonths} months`)}
        ${
          loan.downPaymentDueAt
            ? row("Pay the down payment by", formatDate(loan.downPaymentDueAt, { withTime: true }))
            : ""
        }
        <p>The product is reserved for you until then. Open your loan page for how to pay.</p>
      `,
    },

    ACTIVE: {
      title: "Your EMI plan is active",
      content: `
        <p>We have received your down payment. Your EMI plan for <strong>${productName}</strong> is now active.</p>
        ${row("Monthly installment", money(loan.monthlyEmi))}
        ${row("Plan", `${loan.tenureMonths} months`)}
        ${loan.firstDueDate ? row("First installment due", formatDate(loan.firstDueDate)) : ""}
      `,
    },

    REJECTED: {
      title: "EMI application not approved",
      content: `
        <p>We are sorry. Your EMI application for <strong>${productName}</strong> was not approved.</p>
        ${reason ? row("Reason", reason) : ""}
        <p>You can still buy this product with any of our other payment methods.</p>
      `,
    },

    CANCELLED: {
      title: "EMI application cancelled",
      content: `
        <p>Your EMI application for <strong>${productName}</strong> has been cancelled.</p>
        ${reason ? row("Reason", reason) : ""}
        <p>You are welcome to apply again at any time.</p>
      `,
    },

    COMPLETED: {
      title: "EMI plan completed",
      content: `
        <p>Congratulations! You have paid every installment for <strong>${productName}</strong>.</p>
        <p>Thank you for choosing ${escapeHtml(SITE_NAME)}.</p>
      `,
    },

    INSTALLMENT_DUE_SOON: {
      title: `Installment ${installmentNo} is due soon`,
      content: `
        <p>A reminder that an installment for <strong>${productName}</strong> is coming up.</p>
        ${installment ? row("Amount due", money(installment.remainingAmount)) : ""}
        ${installment?.dueDate ? row("Due date", formatDate(installment.dueDate)) : ""}
        <p>Paying on time avoids a late fee.</p>
      `,
    },

    INSTALLMENT_OVERDUE: {
      title: `Installment ${installmentNo} is overdue`,
      content: `
        <p>An installment for <strong>${productName}</strong> has not been paid.</p>
        ${installment ? row("Amount due now", money(installment.remainingAmount)) : ""}
        ${installment?.lateFee ? row("Includes late fee", money(installment.lateFee)) : ""}
        ${installment?.dueDate ? row("Was due on", formatDate(installment.dueDate)) : ""}
        <p>Please pay as soon as possible, or contact us if you need help.</p>
      `,
    },

    INSTALLMENT_RESCHEDULED: {
      title: `Installment ${installmentNo} rescheduled`,
      content: `
        <p>The due date of an installment for <strong>${productName}</strong> has been changed.</p>
        ${installment?.dueDate ? row("New due date", formatDate(installment.dueDate)) : ""}
      `,
    },

    INSTALLMENT_AMOUNT_UPDATED: {
      title: `Installment ${installmentNo} amount updated`,
      content: `
        <p>The amount of an installment for <strong>${productName}</strong> has been updated.</p>
        ${installment?.amount ? row("New amount", money(installment.amount)) : ""}
      `,
    },

    LATE_FEE_ADDED: {
      title: `Late fee added to installment ${installmentNo}`,
      content: `
        <p>A late fee has been added to an installment for <strong>${productName}</strong>.</p>
        ${installment?.lateFee ? row("Late fee", money(installment.lateFee)) : ""}
        ${installment ? row("Amount due now", money(installment.remainingAmount)) : ""}
      `,
    },

    LATE_FEE_REMOVED: {
      title: `Late fee removed from installment ${installmentNo}`,
      content: `
        <p>The late fee on an installment for <strong>${productName}</strong> has been removed.</p>
        ${installment ? row("Amount due now", money(installment.remainingAmount)) : ""}
      `,
    },

    INSTALLMENT_WAIVED: {
      title: `Installment ${installmentNo} waived`,
      content: `
        <p>An installment for <strong>${productName}</strong> has been waived by our team. You do not need to pay it.</p>
      `,
    },

    INSTALLMENT_RESET: {
      title: `Installment ${installmentNo} updated`,
      content: `
        <p>An installment for <strong>${productName}</strong> has been reset by our team and is open for payment again.</p>
        ${installment ? row("Amount due", money(installment.remainingAmount)) : ""}
      `,
    },
  };

  const item = data[type];

  if (!item) {
    console.warn(`[LOAN_EMAIL] Unknown email type: ${type}`);
    return;
  }

  return sendMail({
    to: userEmail,
    subject: `${item.title} — ${SITE_NAME}`,
    html: emailLayout({
      title: item.title,
      body: `<p>Hello ${userName},</p>${item.content}${emailButton(loanUrl, "View your EMI plan", "#2563eb")}`,
      accent: "#2563eb",
    }),
    text: `${item.title}\n\nView details: ${loanUrl}`,
  });
}
