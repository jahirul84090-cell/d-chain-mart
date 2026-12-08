import React from "react";
import Image from "next/image";
import Link from "next/link";
import { getCategories, safely } from "@/lib/storefront";
import SectionHeading from "@/components/others/SectionHeading";

const getTopCategories = () => safely(getCategories(), []);

const CategoryCard = ({ category }) => (
  <Link
    href={`/category/${category.slug}`}
    className="group flex w-20 shrink-0 snap-start flex-col items-center text-center sm:w-24 md:w-auto"
  >
    <span className="relative block h-16 w-16 overflow-hidden rounded-full border border-gray-200 bg-gray-50 transition group-hover:border-primary sm:h-20 sm:w-20">
      <Image
        src={category.imageUrl || "/placeholder.png"}
        alt=""
        fill
        sizes="80px"
        className="object-cover"
      />
    </span>
    <span className="mt-2 line-clamp-2 text-xs font-medium leading-4 text-gray-800 transition-colors group-hover:text-primary sm:text-sm">
      {category.name}
    </span>
  </Link>
);

// Phones: one swipeable row. Larger screens: a grid.
const TopCategories = async () => {
  const topCategories = await getTopCategories();
  if (!topCategories.length) return null;

  return (
    <section className="container mx-auto pt-8" aria-labelledby="categories-heading">
      <SectionHeading id="categories-heading" title="Shop by Category" href="/category" />
      <div className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:grid md:grid-cols-6 md:gap-5 md:overflow-visible md:px-0 lg:grid-cols-8">
        {topCategories.map((category) => (
          <CategoryCard key={category.id} category={category} />
        ))}
      </div>
    </section>
  );
};

export default TopCategories;
