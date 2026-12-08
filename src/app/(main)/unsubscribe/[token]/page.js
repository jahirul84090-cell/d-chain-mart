import UnsubscribeClient from "./UnsubscribeClient";

export const metadata = {
  title: "Unsubscribe",
  // Nothing good comes of these pages being indexed.
  robots: { index: false, follow: false },
};

export default async function Page({ params }) {
  const { token } = await params;
  return <UnsubscribeClient token={token} />;
}
