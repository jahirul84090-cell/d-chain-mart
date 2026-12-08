"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import Image from "next/image";
import { useForm } from "react-hook-form";
import { toast } from "react-toastify";
import {
  Loader2,
  Trash2,
  Pencil,
  MapPin,
  MoreVertical,
  Plus,
  Star,
  ImageIcon,
  AlertTriangle,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

// Matches the server rules in PATCH /api/profile.
const MAX_AVATAR_BYTES = 1 * 1024 * 1024;
const ALLOWED_AVATAR_TYPES = ["image/jpeg", "image/jpg", "image/png"];
const MAX_NAME_LENGTH = 80;

const ADDRESS_FIELDS = [
  { name: "street", label: "Street address", required: true },
  { name: "city", label: "City", required: true },
  { name: "state", label: "State / Division", required: false },
  { name: "zipCode", label: "Postcode", required: false },
  { name: "country", label: "Country", required: true },
  { name: "phoneNumber", label: "Phone number", required: false },
];

function ProfileSkeleton() {
  return (
    <div className="container mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:py-12">
      <Skeleton className="mb-10 h-64 w-full rounded-2xl" />
      <Skeleton className="h-96 w-full rounded-2xl" />
      <span className="sr-only" role="status">
        Loading your profile…
      </span>
    </div>
  );
}

export default function UserProfile() {
  const [user, setUser] = useState(null);
  const [addresses, setAddresses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [addressesLoading, setAddressesLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [search, setSearch] = useState("");
  const [imagePreview, setImagePreview] = useState(null);
  const [addressToDelete, setAddressToDelete] = useState(null);
  const [addressToEdit, setAddressToEdit] = useState(null);
  const [savingAddress, setSavingAddress] = useState(false);

  // Tracks the blob URL we created so cleanup revokes the right one. The
  // previous cleanup closed over the *previous* render's value, leaking every
  // new preview and revoking a URL that was still on screen.
  const objectUrlRef = useRef(null);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm({ defaultValues: { name: "", image: null } });

  const editForm = useForm();
  const watchImage = watch("image");

  // ── Avatar preview ────────────────────────────────────────────────────────
  useEffect(() => {
    const file = watchImage?.[0];

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }

    if (file) {
      const url = URL.createObjectURL(file);
      objectUrlRef.current = url;
      setImagePreview(url);
    } else {
      // Fall back to the saved avatar rather than blanking it — clearing the
      // file input used to make it look like the account had no photo.
      setImagePreview(user?.image || null);
    }
  }, [watchImage, user?.image]);

  useEffect(
    () => () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    },
    []
  );

  // ── Data ──────────────────────────────────────────────────────────────────
  const loadAddresses = useCallback(async (term) => {
    setAddressesLoading(true);
    try {
      const params = new URLSearchParams({ search: term || "" });
      const response = await fetch(`/api/profile/address?${params}`);
      if (!response.ok) throw new Error("Failed to fetch addresses");
      const { addresses } = await response.json();
      setAddresses(addresses || []);
    } catch (error) {
      console.error("Error fetching addresses:", error);
      toast.error(error.message);
    } finally {
      setAddressesLoading(false);
    }
  }, []);

  useEffect(() => {
    async function loadProfile() {
      setLoading(true);
      setLoadError(null);
      try {
        const response = await fetch("/api/profile");
        if (!response.ok) throw new Error("Failed to fetch user profile");
        const { user } = await response.json();
        setUser(user);
        setValue("name", user.name || "");
      } catch (error) {
        console.error("Error fetching profile:", error);
        setLoadError(error.message);
      } finally {
        setLoading(false);
      }
    }
    loadProfile();
  }, [setValue]);

  // Debounced, and scoped to addresses. Every keystroke used to refetch the
  // whole profile as well as the address list.
  useEffect(() => {
    const timer = setTimeout(() => loadAddresses(search), 300);
    return () => clearTimeout(timer);
  }, [search, loadAddresses]);

  // ── Actions ───────────────────────────────────────────────────────────────
  async function onSubmit(data) {
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("name", data.name);
      if (data.image?.[0]) formData.append("image", data.image[0]);

      const response = await fetch("/api/profile", {
        method: "PATCH",
        body: formData,
      });
      const payload = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(payload.error || "Failed to update profile");
      }

      setUser((prev) => ({ ...prev, ...payload.user }));
      setValue("image", null);
      toast.success("Profile updated");
    } catch (error) {
      console.error("Error updating profile:", error);
      toast.error(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!addressToDelete) return;
    const target = addressToDelete;
    setAddressToDelete(null);

    try {
      const response = await fetch("/api/profile/address", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: target.id }),
      });
      const payload = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(payload.error || "Failed to delete address");
      }

      setAddresses((prev) => prev.filter((a) => a.id !== target.id));
      toast.success("Address deleted");
    } catch (error) {
      console.error("Error deleting address:", error);
      toast.error(error.message);
    }
  }

  function openEdit(address) {
    editForm.reset({
      street: address.street || "",
      city: address.city || "",
      state: address.state || "",
      zipCode: address.zipCode || "",
      country: address.country || "",
      phoneNumber: address.phoneNumber || "",
      isDefault: Boolean(address.isDefault),
    });
    setAddressToEdit(address);
  }

  async function saveAddress(values) {
    setSavingAddress(true);
    try {
      const response = await fetch("/api/profile/address", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: addressToEdit.id, ...values }),
      });
      const payload = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(payload.error || "Failed to update address");
      }

      // Setting one default clears the others server-side, so mirror that here
      // instead of refetching.
      setAddresses((prev) =>
        prev.map((a) =>
          a.id === addressToEdit.id
            ? { ...a, ...values }
            : values.isDefault
              ? { ...a, isDefault: false }
              : a
        )
      );

      setAddressToEdit(null);
      toast.success("Address updated");
    } catch (error) {
      console.error("Error updating address:", error);
      toast.error(error.message);
    } finally {
      setSavingAddress(false);
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────
  if (loading) return <ProfileSkeleton />;

  if (loadError || !user) {
    return (
      <div className="container mx-auto max-w-2xl px-4 py-16">
        <Card className="rounded-2xl border-border p-10 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
            <AlertTriangle className="h-6 w-6 text-destructive" />
          </div>
          <h1 className="text-lg font-semibold">We could not load your profile</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {loadError || "Please try again."}
          </p>
          <Button
            className="mt-6 rounded-xl"
            onClick={() => window.location.reload()}
          >
            Try again
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-muted/40">
      <div className="container mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:py-12">
        {/* ── Account ────────────────────────────────────────────────────── */}
        <Card className="mb-10 rounded-2xl border-border">
          <CardHeader className="p-6 sm:p-8">
            <CardTitle className="text-2xl font-extrabold tracking-tight sm:text-3xl">
              Account Overview
            </CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              Your name and photo appear on your orders and reviews.
            </p>
          </CardHeader>

          <CardContent className="p-6 pt-0 sm:p-8 sm:pt-0">
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-8">
              <div className="flex flex-col items-center gap-8 md:flex-row md:items-start">
                <div className="flex flex-col items-center">
                  <div className="relative h-32 w-32 overflow-hidden rounded-full border-4 border-border bg-muted shadow-sm">
                    {imagePreview ? (
                      <Image
                        src={imagePreview}
                        alt="Profile photo"
                        fill
                        sizes="128px"
                        // `layout`/`objectFit` are Next 12 props, ignored in 15
                        // — the avatar was stretching rather than cropping.
                        className="object-cover"
                        priority
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                        <ImageIcon className="h-12 w-12" />
                      </div>
                    )}
                  </div>

                  <Label
                    htmlFor="image"
                    className="mt-4 inline-flex cursor-pointer items-center rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
                  >
                    <Plus className="mr-2 h-4 w-4" /> Change photo
                  </Label>
                  <p className="mt-2 text-xs text-muted-foreground">
                    JPEG or PNG, up to 1MB
                  </p>

                  <Input
                    id="image"
                    type="file"
                    accept="image/jpeg,image/png"
                    className="hidden"
                    {...register("image", {
                      validate: (value) => {
                        const file = value?.[0];
                        if (!file) return true;
                        if (file.size > MAX_AVATAR_BYTES)
                          return "File size must be under 1MB.";
                        if (!ALLOWED_AVATAR_TYPES.includes(file.type))
                          return "Only JPEG and PNG files are accepted.";
                        return true;
                      },
                    })}
                  />
                  {errors.image && (
                    <p className="mt-2 text-sm text-destructive">
                      {errors.image.message}
                    </p>
                  )}
                </div>

                <div className="w-full flex-1 space-y-6">
                  <div className="space-y-1.5">
                    <Label htmlFor="email">Email address</Label>
                    <Input
                      id="email"
                      value={user.email}
                      disabled
                      className="rounded-xl bg-muted"
                    />
                    <p className="text-xs text-muted-foreground">
                      Your email is used to sign in and cannot be changed here.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="name">Full name</Label>
                    <Input
                      id="name"
                      className="rounded-xl"
                      aria-invalid={Boolean(errors.name)}
                      {...register("name", {
                        required: "Name is required",
                        maxLength: {
                          value: MAX_NAME_LENGTH,
                          message: `Name must be ${MAX_NAME_LENGTH} characters or fewer.`,
                        },
                      })}
                    />
                    {errors.name && (
                      <p className="text-sm text-destructive">
                        {errors.name.message}
                      </p>
                    )}
                  </div>

                  <Button
                    type="submit"
                    disabled={submitting}
                    className="h-11 rounded-xl px-7 font-semibold"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Saving…
                      </>
                    ) : (
                      "Save changes"
                    )}
                  </Button>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* ── Addresses ──────────────────────────────────────────────────── */}
        <Card className="rounded-2xl border-border">
          <CardHeader className="p-6 sm:p-8">
            <CardTitle className="text-2xl font-extrabold tracking-tight sm:text-3xl">
              Your Addresses
            </CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              Manage the addresses you ship to.
            </p>
          </CardHeader>

          <CardContent className="p-6 pt-0 sm:p-8 sm:pt-0">
            <div className="mb-8 flex flex-col items-stretch gap-4 md:flex-row md:items-center md:justify-between">
              <div className="relative w-full md:w-80">
                <Input
                  placeholder="Search by city…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label="Search addresses by city"
                  className="rounded-xl pr-9"
                />
                {addressesLoading && (
                  <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />
                )}
              </div>

              <Button asChild className="h-11 rounded-xl px-7 font-semibold">
                <Link href="/profile/address/add">
                  <Plus className="mr-2 h-4 w-4" /> Add new address
                </Link>
              </Button>
            </div>

            {addresses.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border py-14 text-center">
                <MapPin className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  {search
                    ? `No addresses match “${search}”.`
                    : "No addresses yet. Add one to speed up checkout."}
                </p>
              </div>
            ) : (
              <ul className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {addresses.map((address) => (
                  <li key={address.id}>
                    <Card className="relative h-full rounded-2xl border-border transition-shadow hover:shadow-md">
                      <CardContent className="p-6">
                        <div className="mb-4 flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <MapPin className="h-5 w-5 shrink-0 text-muted-foreground" />
                            <h3 className="truncate text-base font-semibold">
                              {address.street}
                            </h3>
                          </div>

                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="ghost"
                                className="h-8 w-8 shrink-0 rounded-full p-0"
                                aria-label={`Actions for ${address.street}`}
                              >
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => openEdit(address)}>
                                <Pencil className="mr-2 h-4 w-4" /> Edit
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                onClick={() => setAddressToDelete(address)}
                              >
                                <Trash2 className="mr-2 h-4 w-4" /> Delete
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>

                        <div className="space-y-1 text-sm text-muted-foreground">
                          <p>
                            {address.city}
                            {address.state ? `, ${address.state}` : ""}
                            {address.zipCode ? ` ${address.zipCode}` : ""}
                          </p>
                          <p>{address.country}</p>
                          {address.phoneNumber && <p>{address.phoneNumber}</p>}
                        </div>

                        {address.isDefault && (
                          <Badge variant="secondary" className="mt-4 gap-1">
                            <Star className="h-3 w-3 fill-current" />
                            Default
                          </Badge>
                        )}
                      </CardContent>
                    </Card>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ── Edit address ─────────────────────────────────────────────────── */}
      {/* The Edit action used to route to /profile/addresses/edit/[id], which
          does not exist — a 404 every time. The API has always supported
          PATCH, so it is wired up here instead. */}
      <Dialog
        open={Boolean(addressToEdit)}
        onOpenChange={(open) => !open && setAddressToEdit(null)}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit address</DialogTitle>
            <DialogDescription>
              Changes apply to future orders only.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={editForm.handleSubmit(saveAddress)}
            className="space-y-4"
          >
            {ADDRESS_FIELDS.map((field) => (
              <div key={field.name} className="space-y-1.5">
                <Label htmlFor={`edit-${field.name}`}>
                  {field.label}
                  {field.required && (
                    <span className="ml-0.5 text-destructive">*</span>
                  )}
                </Label>
                <Input
                  id={`edit-${field.name}`}
                  className="rounded-xl"
                  aria-invalid={Boolean(editForm.formState.errors[field.name])}
                  {...editForm.register(field.name, {
                    required: field.required
                      ? `${field.label} is required`
                      : false,
                  })}
                />
                {editForm.formState.errors[field.name] && (
                  <p className="text-sm text-destructive">
                    {editForm.formState.errors[field.name].message}
                  </p>
                )}
              </div>
            ))}

            <div className="flex items-center justify-between rounded-xl border border-border p-3">
              <div>
                <Label htmlFor="edit-isDefault" className="cursor-pointer">
                  Default address
                </Label>
                <p className="text-xs text-muted-foreground">
                  Pre-selected at checkout.
                </p>
              </div>
              <Switch
                id="edit-isDefault"
                checked={Boolean(editForm.watch("isDefault"))}
                onCheckedChange={(checked) =>
                  editForm.setValue("isDefault", checked)
                }
              />
            </div>

            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                className="rounded-xl"
                onClick={() => setAddressToEdit(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="rounded-xl"
                disabled={savingAddress}
              >
                {savingAddress ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Saving…
                  </>
                ) : (
                  "Save address"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ── Delete address ───────────────────────────────────────────────── */}
      <AlertDialog
        open={Boolean(addressToDelete)}
        onOpenChange={(open) => !open && setAddressToDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this address?</AlertDialogTitle>
            <AlertDialogDescription>
              {addressToDelete?.street} will be removed from your account. This
              cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
