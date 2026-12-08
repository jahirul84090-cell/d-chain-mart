// Heading shared by the server-rendered shop fallback and the interactive
// catalogue, so the page looks the same before and after JavaScript loads.
export default function ShopHeading() {
  return (
    <div className="border-b border-border bg-background">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <h1 className="text-2xl font-medium tracking-[-0.01em] sm:text-[28px]">
          Shop all products
        </h1>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
          Mobiles, laptops, smart watches and accessories with cash on delivery
          and EMI across Bangladesh
        </p>
      </div>
    </div>
  );
}
