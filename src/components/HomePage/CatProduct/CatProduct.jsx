import React from "react";
import ShowNewArrivals from "../NewArrivals/ShowNewArrivals";
import { getFeaturedCategoryWithProducts, safely } from "@/lib/storefront";

const getCatProduct = () => safely(getFeaturedCategoryWithProducts(), null);

// Homepage block for one featured category. If there is nothing to show
// (no category yet, or the query failed) the section is simply left out;
// visitors never see an error message here.
const CatProduct = async () => {
  const data = await getCatProduct();

  if (!data?.name || !Array.isArray(data.products) || data.products.length === 0) {
    return null;
  }

  const { name, slug, products } = data;

  const productsWithCategory = products.map((product) => ({
    ...product,
    category: { name },
  }));

  return (
    <section aria-label={name}>
      <ShowNewArrivals
        products={productsWithCategory}
        isHeading={true}
        title={name}
        subtitle="Popular picks from this category."
        href={`/category/${slug}`}
      />
    </section>
  );
};

export default CatProduct;
