"use client";

import { useState, useEffect, useRef } from "react";
import Image from "next/image";
import { useRouter, useParams } from "next/navigation";
import { useForm, Controller } from "react-hook-form";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { ImagePlus, Loader2, X } from "lucide-react";
import { toast } from "react-toastify";

import dynamic from "next/dynamic";
import "react-quill-new/dist/quill.snow.css";
import ImageViewer from "../Media/ImageViewer";
import { slugify, slugError } from "@/lib/slug";
import ProductExtraFields from "./ProductExtraFields";
import AdminPageHeader from "@/components/Admin/Dashboard/AdminPageHeader";

const ReactQuill = dynamic(() => import("react-quill-new"), { ssr: false });

/* ── One part of the form ────────────────────────────────────── */
function Section({ title, hint, children }) {
  return (
    <section className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900">
      <div className="border-b border-gray-100 dark:border-gray-800 px-5 py-4">
        <h2 className="text-sm font-medium text-gray-900 dark:text-gray-100">{title}</h2>
        {hint && <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{hint}</p>}
      </div>
      <div className="space-y-4 p-5">{children}</div>
    </section>
  );
}

// Only a few fields are genuinely optional, so those are the ones marked.
function Optional() {
  return <span className="ml-2 text-xs font-normal text-gray-500 dark:text-gray-400">optional</span>;
}

export default function EditProduct() {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  // react-hook-form reports the form as edited before anything is typed,
  // because the rich-text editor writes an empty paragraph when it mounts.
  // A real input event cannot happen without the user, so that is the signal.
  const [edited, setEdited] = useState(false);
  const [mainImageViewerOpen, setMainImageViewerOpen] = useState(false);
  const [imagesViewerOpen, setImagesViewerOpen] = useState(false);
  const router = useRouter();
  const { id } = useParams();
  // An existing product already has a link customers may have shared, so
  // unlike Add product the link is never rewritten from the name on its own.
  const slugEdited = useRef(true);

  const form = useForm({
    defaultValues: {
      name: "",
      slug: "",
      description: "",
      shortdescription: "",
      price: "",
      oldPrice: "",
      discount: 0,
      stockAmount: "",
      availableSizes: "",
      availableColors: "",
      isFeatured: false,
      isPopular: false,
      isNewArrival: false,
      isSlider: false,
      isActive: true,
      categoryId: "",
      mainImage: "",
      images: [],
      buyingPrice: "",
      brand: "",
      sku: "",
      gtin: "",
      metaTitle: "",
      metaDescription: "",
    },
  });

  const { setValue } = form;

  const quillModules = {
    toolbar: [
      [{ header: [1, 2, false] }],
      ["bold", "italic", "underline"],
      [{ list: "ordered" }, { list: "bullet" }],
      ["link"],
      ["clean"],
    ],
  };

  useEffect(() => {
    async function fetchData() {
      if (!id) {
        toast.error("That product link is missing an id");
        router.push("/dashboard/product/manage");
        return;
      }

      try {
        const [productRes, categoriesRes] = await Promise.all([
          fetch(`/api/admin/product/${id}`),
          fetch("/api/admin/categories"),
        ]);

        if (!productRes.ok) throw new Error("Could not load that product");
        if (!categoriesRes.ok) throw new Error("Could not load the categories");

        const { product } = await productRes.json();
        const { categories } = await categoriesRes.json();

        if (!product) {
          toast.error("That product no longer exists");
          router.push("/dashboard/product/manage");
          return;
        }

        form.reset({
          name: product.name || "",
          slug: product.slug || "",
          description: product.description || "",
          shortdescription: product.shortdescription || "",
          price: product.price?.toString() || "",
          oldPrice: product.oldPrice?.toString() || "",
          discount: product.discount || 0,
          stockAmount: product.stockAmount?.toString() || "",
          availableSizes: product.availableSizes || "",
          availableColors: product.availableColors || "",
          isFeatured: !!product.isFeatured,
          isPopular: !!product.isPopular,
          isNewArrival: !!product.isNewArrival,
          isSlider: !!product.isSlider,
          isActive: !!product.isActive,
          categoryId: product.categoryId || "",
          mainImage: product.mainImage || "",
          images: (product.images || []).map((img) => img.url),
          buyingPrice: product.buyingPrice ? String(product.buyingPrice) : "",
          brand: product.brand || "",
          sku: product.sku || "",
          gtin: product.gtin || "",
          metaTitle: product.metaTitle || "",
          metaDescription: product.metaDescription || "",
        });

        setCategories(categories);
      } catch (error) {
        console.error("Error fetching data:", error);
        toast.error(error.message || "Could not load that product");
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, [id, form, router]);

  // The discount is worked out from the two prices, never typed.
  useEffect(() => {
    const subscription = form.watch((value, { name }) => {
      if (name === "price" || name === "oldPrice") {
        const price = parseFloat(value.price);
        const oldPrice = parseFloat(value.oldPrice);

        if (oldPrice > price && !isNaN(price) && !isNaN(oldPrice)) {
          form.setValue("discount", Math.round(((oldPrice - price) / oldPrice) * 100));
        } else {
          form.setValue("discount", 0);
        }
      }
    });

    return () => subscription.unsubscribe();
  }, [form]);

  async function handleUpdate(data) {
    setSaving(true);
    try {
      const payload = {
        ...data,
        id,
        price: parseFloat(data.price),
        oldPrice: data.oldPrice ? parseFloat(data.oldPrice) : null,
        stockAmount: parseInt(data.stockAmount, 10),
      };

      const response = await fetch("/api/admin/product", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (response.ok) {
        toast.success("Product saved");
        router.push("/dashboard/product/manage");
      } else {
        const { error } = await response.json();
        throw new Error(error || "Could not save the product");
      }
    } catch (error) {
      console.error("Error updating product:", error);
      toast.error(error.message || "Could not save the product");
    } finally {
      setSaving(false);
    }
  }

  function handleSelectMainImage(url) {
    form.setValue("mainImage", url, { shouldValidate: true });
    setMainImageViewerOpen(false);
  }

  function handleSelectImages(urls) {
    form.setValue("images", urls);
    setImagesViewerOpen(false);
  }

  const discount = form.watch("discount");
  const price = parseFloat(form.watch("price"));
  const buyingPrice = parseFloat(form.watch("buyingPrice"));
  const margin =
    buyingPrice > 0 && price > 0 ? ((price - buyingPrice) / buyingPrice) * 100 : null;

  // The skeleton mirrors the real sections, so the page does not jump when
  // the product arrives.
  if (loading) {
    return (
      <div className="space-y-6 p-4 sm:p-6">
        <div className="space-y-2">
          <Skeleton className="h-8 w-44" />
          <Skeleton className="h-4 w-72" />
        </div>
        {[4, 4, 3].map((rows, section) => (
          <div
            key={section}
            className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
          >
            <div className="border-b border-gray-100 dark:border-gray-800 px-5 py-4">
              <Skeleton className="h-4 w-32" />
            </div>
            <div className="space-y-4 p-5">
              {Array.from({ length: rows }).map((_, row) => (
                <div key={row} className="space-y-2">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-9 w-full" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <AdminPageHeader
        title="Edit product"
        description="Change what customers see in the catalogue"
      />

      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(handleUpdate)}
          onInput={() => setEdited(true)}
          className="space-y-6"
        >
          <Section title="Basics">
            <FormField
              control={form.control}
              name="name"
              rules={{ required: "Give the product a name" }}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Name</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      onChange={(e) => {
                        field.onChange(e);
                        if (!slugEdited.current) {
                          form.setValue("slug", slugify(e.target.value), {
                            shouldValidate: form.formState.isSubmitted,
                          });
                        }
                      }}
                      placeholder="Samsung Galaxy A55 5G"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="slug"
              rules={{
                required: "The product needs a link",
                validate: (value) => slugError(value) || true,
              }}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Link</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      onChange={(e) => {
                        slugEdited.current = true;
                        field.onChange(e);
                      }}
                      onBlur={(e) => {
                        field.onChange(slugify(e.target.value));
                        field.onBlur();
                      }}
                      placeholder="samsung-galaxy-a55-5g"
                    />
                  </FormControl>
                  {/* The one line of this form that shows the customer's view. */}
                  <p className="font-mono text-xs text-gray-500 dark:text-gray-400">
                    dchinmart.com/{field.value || "product-link"}
                  </p>
                  {/* Changing it breaks any link already shared or indexed. */}
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Existing links to this product stop working if you change this
                  </p>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="shortdescription"
              rules={{ required: "Write a short description, it is used in Google results too" }}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Short description</FormLabel>
                  <FormControl>
                    <Textarea
                      {...field}
                      placeholder="One or two lines, shown in listings and in Google results"
                      rows={2}
                      maxLength={200}
                    />
                  </FormControl>
                  <p className="text-xs tabular-nums text-gray-500 dark:text-gray-400">
                    {(field.value || "").length}/200
                  </p>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="description"
              render={() => (
                <FormItem>
                  <FormLabel className="flex items-baseline">
                    Full description
                    <Optional />
                  </FormLabel>
                  <FormControl>
                    <Controller
                      name="description"
                      control={form.control}
                      render={({ field: { onChange, value } }) => (
                        <div className="overflow-hidden rounded-md border border-input [&_.ql-container]:min-h-[180px] [&_.ql-container]:border-0 [&_.ql-toolbar]:border-0 [&_.ql-toolbar]:border-b [&_.ql-toolbar]:border-gray-100 dark:border-gray-800">
                          <ReactQuill
                            theme="snow"
                            value={value}
                            onChange={(html) => {
                              if (!value && (html === "" || html === "<p><br></p>")) return;
                              onChange(html);
                            }}
                            modules={quillModules}
                            placeholder="Specifications, what is in the box, warranty"
                          />
                        </div>
                      )}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </Section>

          {/* The money. Kept on one row so the margin reads at a glance. */}
          <Section
            title="Price and stock"
            hint="Set an old price to show a discount on the product page"
          >
            {/* items-start: the Discount cell has an extra helper line the
                other three do not, and a grid's default align-items:stretch
                would otherwise force every label to match its height. */}
            <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <FormField
                control={form.control}
                name="price"
                rules={{
                  required: "Set a price",
                  min: { value: 0, message: "Price cannot be negative" },
                }}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Price ৳</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        type="number"
                        step="0.01"
                        placeholder="0"
                        onChange={(e) => {
                          field.onChange(e);
                          form.trigger("oldPrice");
                        }}
                        className="tabular-nums"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="oldPrice"
                rules={{
                  min: { value: 0, message: "Old price cannot be negative" },
                  validate: (value) =>
                    !value ||
                    parseFloat(value) >= parseFloat(form.getValues("price")) ||
                    "The old price has to be higher than the price",
                }}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="flex items-baseline">
                      Old price ৳
                      <Optional />
                    </FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        type="number"
                        step="0.01"
                        placeholder="0"
                        className="tabular-nums"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Worked out from the two prices, so it is shown rather than
                  offered as a field that looks editable but is not. */}
              <FormItem>
                <FormLabel>Discount</FormLabel>
                <div className="flex h-9 items-center rounded-md border border-dashed border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 px-3 text-sm tabular-nums text-gray-900 dark:text-gray-100">
                  {discount > 0 ? `${discount}% off` : "—"}
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400">Worked out for you</p>
              </FormItem>

              <FormField
                control={form.control}
                name="stockAmount"
                rules={{
                  required: "Set how many are in stock",
                  min: { value: 0, message: "Stock cannot be negative" },
                }}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>In stock</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        type="number"
                        placeholder="0"
                        className="tabular-nums"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {margin !== null && (
              <p className="text-sm tabular-nums text-gray-500 dark:text-gray-400">
                Margin on your cost:{" "}
                <span
                  className={`font-medium ${
                    margin >= 20
                      ? "text-emerald-600"
                      : margin >= 10
                      ? "text-amber-700"
                      : "text-red-600"
                  }`}
                >
                  {margin.toFixed(1)}%
                </span>
              </p>
            )}
          </Section>

          <Section title="Category and variants">
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField
                control={form.control}
                name="categoryId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Category</FormLabel>
                    <FormControl>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Choose a category" />
                        </SelectTrigger>
                        <SelectContent>
                          {categories.map((category) => (
                            <SelectItem key={category.id} value={category.id}>
                              {category.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="availableSizes"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="flex items-baseline">
                      Sizes
                      <Optional />
                    </FormLabel>
                    <FormControl>
                      <Input {...field} placeholder="S, M, L, XL" />
                    </FormControl>
                    <p className="text-xs text-gray-500 dark:text-gray-400">Separate with commas</p>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="availableColors"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="flex items-baseline">
                      Colours
                      <Optional />
                    </FormLabel>
                    <FormControl>
                      <Input {...field} placeholder="Black, Blue, Green" />
                    </FormControl>
                    <p className="text-xs text-gray-500 dark:text-gray-400">Separate with commas</p>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          </Section>

          <Section title="Photos" hint="The first one is what customers see in listings">
            <div className="grid gap-5 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="mainImage"
                rules={{ required: "Choose the main photo" }}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Main photo</FormLabel>
                    {/* A product is not round, so it is previewed as the
                        rectangle it will appear in. */}
                    {field.value ? (
                      <div className="relative size-32 overflow-hidden rounded-md border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60">
                        <Image
                          src={field.value}
                          alt="The main product photo"
                          fill
                          sizes="128px"
                          className="object-contain p-2"
                        />
                        <button
                          type="button"
                          onClick={() => form.setValue("mainImage", "")}
                          aria-label="Remove the main photo"
                          className="absolute right-1 top-1 flex size-5 items-center justify-center rounded-sm bg-gray-900/70 text-white transition-colors hover:bg-gray-900"
                        >
                          <X className="size-3" aria-hidden="true" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setMainImageViewerOpen(true)}
                        className="flex size-32 flex-col items-center justify-center gap-2 rounded-md border border-dashed border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400 transition-colors hover:border-gray-400 hover:dark:border-gray-500 hover:text-gray-900 hover:dark:text-gray-100"
                      >
                        <ImagePlus className="size-5" aria-hidden="true" />
                        <span className="text-xs">Choose a photo</span>
                      </button>
                    )}
                    {field.value && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        // w-fit: FormItem is a grid, which would otherwise
                        // stretch this to the full column width.
                        className="w-fit"
                        onClick={() => setMainImageViewerOpen(true)}
                      >
                        Change
                      </Button>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="images"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="flex items-baseline">
                      More photos
                      <span className="ml-2 text-xs font-normal tabular-nums text-gray-500 dark:text-gray-400">
                        {field.value.length}/10
                      </span>
                    </FormLabel>
                    <div className="flex flex-wrap gap-2">
                      {field.value.map((url, index) => (
                        <div
                          key={url}
                          className="group relative size-16 overflow-hidden rounded-md border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60"
                        >
                          <Image
                            src={url}
                            alt={`Photo ${index + 1}`}
                            fill
                            sizes="64px"
                            className="object-contain p-1"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              form.setValue(
                                "images",
                                field.value.filter((_, i) => i !== index)
                              )
                            }
                            aria-label={`Remove photo ${index + 1}`}
                            className="absolute right-0.5 top-0.5 flex size-4 items-center justify-center rounded-sm bg-gray-900/70 text-white opacity-0 transition-opacity hover:bg-gray-900 focus-visible:opacity-100 group-hover:opacity-100"
                          >
                            <X className="size-2.5" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                      {field.value.length < 10 && (
                        <button
                          type="button"
                          onClick={() => setImagesViewerOpen(true)}
                          aria-label="Choose more photos"
                          className="flex size-16 items-center justify-center rounded-md border border-dashed border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400 transition-colors hover:border-gray-400 hover:dark:border-gray-500 hover:text-gray-900 hover:dark:text-gray-100"
                        >
                          <ImagePlus className="size-5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          </Section>

          <Section title="Where it shows" hint="Turn off Live to keep it hidden from the shop">
            <div className="flex flex-wrap gap-x-8 gap-y-4">
              {[
                ["isActive", "Live"],
                ["isFeatured", "Featured"],
                ["isPopular", "Popular"],
                ["isNewArrival", "New arrival"],
                ["isSlider", "On the slider"],
              ].map(([name, label]) => (
                <FormField
                  key={name}
                  control={form.control}
                  name={name}
                  render={({ field }) => (
                    <FormItem className="flex items-center gap-2 space-y-0">
                      <FormControl>
                        <Switch checked={field.value} onCheckedChange={field.onChange} />
                      </FormControl>
                      <FormLabel className="font-normal">{label}</FormLabel>
                    </FormItem>
                  )}
                />
              ))}
            </div>
          </Section>

          <ProductExtraFields register={form.register} watch={form.watch} />

          {/* Save from anywhere in the form, not only at the end of it.
              Sticky rather than fixed, so it spans the content area on its
              own and keeps working when the sidebar is collapsed. */}
          <div className="sticky bottom-0 -mx-4 border-t border-gray-200 dark:border-gray-700 bg-white/95 dark:bg-gray-900/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
            <div className="flex items-center justify-end gap-3">
              {edited && !saving && (
                <span className="mr-auto text-sm text-gray-500 dark:text-gray-400">Not saved yet</span>
              )}
              <Button
                type="button"
                variant="outline"
                onClick={() => router.push("/dashboard/product/manage")}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving} className="gap-2">
                {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                {saving ? "Saving" : "Save changes"}
              </Button>
            </div>
          </div>
        </form>
      </Form>

      {mainImageViewerOpen && (
        <ImageViewer
          onSelect={handleSelectMainImage}
          onClose={() => setMainImageViewerOpen(false)}
          maxSelection={1}
        />
      )}
      {imagesViewerOpen && (
        <ImageViewer
          onSelect={handleSelectImages}
          onClose={() => setImagesViewerOpen(false)}
          maxSelection={10}
        />
      )}
    </div>
  );
}
