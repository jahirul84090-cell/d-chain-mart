import MergedProductCard from "@/components/productCard/MargedProductCard";
import SectionHeading from "@/components/others/SectionHeading";
import { PRODUCT_GRID } from "@/components/productCard/ProductCardSkeleton";

// An empty section is left out of the page instead of showing a placeholder.
const ShowFeatureProduct = ({ products }) => {
  if (!products?.length) return null;

  return (
    <section className="container mx-auto py-8" aria-labelledby="featured-heading">
      <SectionHeading
        id="featured-heading"
        title="Featured Products"
        subtitle="Hand-picked favourites from our collection."
        href="/allproducts"
      />
      <div className={PRODUCT_GRID}>
        {products.map((product) => (
          <MergedProductCard key={product.id} tags="Hot" product={product} />
        ))}
      </div>
    </section>
  );
};

export default ShowFeatureProduct;
