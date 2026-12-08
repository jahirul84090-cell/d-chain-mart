"use client";

import { useState, useEffect } from "react";
import { useRouter, useParams } from "next/navigation";
import {
  Copy,
  SquareArrowOutUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ShoppingBag,
  DollarSign,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Loader2 } from "lucide-react";
import { toast } from "react-toastify";
import { Badge } from "@/components/ui/badge";
import Link from "next/link";

export default function AdminUserDetailsPage() {
  const router = useRouter();
  const { userId } = useParams();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [expandedOrderId, setExpandedOrderId] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalOrders, setTotalOrders] = useState(0);
  // Computed by the API across every order, not just the page on screen.
  const [totalLTV, setTotalLTV] = useState(0);
  const [averageOrderValue, setAverageOrderValue] = useState(0);
  const pageSize = 10;

  useEffect(() => {
    async function fetchUserDetails() {
      if (!userId) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const response = await fetch(
          `/api/admin/users/${userId}?page=${currentPage}&pageSize=${pageSize}`
        );
        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.error || "Failed to fetch user details");
        }
        const { user, totalOrders, lifetimeValue, averageOrderValue } =
          await response.json();
        setUser(user);
        setTotalOrders(totalOrders);
        setTotalLTV(Number(lifetimeValue) || 0);
        setAverageOrderValue(Number(averageOrderValue) || 0);
      } catch (error) {
        console.error("Error fetching user details:", error);
        toast.error("Failed to load user details: " + error.message, {
          position: "top-right",
        });
        router.push("/dashboard/users");
      } finally {
        setLoading(false);
      }
    }
    fetchUserDetails();
  }, [userId, router, currentPage]);

  const handleCopyUserId = () => {
    navigator.clipboard.writeText(user.id);
    toast.success("User ID copied to clipboard!", { position: "bottom-right" });
  };

  const handleExpandOrder = (orderId) => {
    setExpandedOrderId(expandedOrderId === orderId ? null : orderId);
  };

  const formatRole = (role) => {
    if (!role) return "N/A";
    return role.toLowerCase().replace(/_/g, " ");
  };

  const formatAddress = (address) => {
    if (!address) return "N/A";
    return `${address.street}, ${address.city}, ${address.country}`;
  };

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat("en-BD", {
      style: "currency",
      currency: "BDT",
    }).format(amount);
  };

  const totalPages = Math.ceil(totalOrders / pageSize);


  if (loading) {
    return (
      <div className="container mx-auto p-6 flex justify-center items-center min-h-screen bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 dark:text-blue-400" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="container mx-auto p-6 flex flex-col justify-center items-center min-h-screen bg-background text-foreground">
        <p className="text-muted-foreground text-lg">User not found.</p>
        <Button
          variant="outline"
          onClick={() => router.push("/dashboard/users")}
          className="mt-4 text-blue-600 dark:text-blue-400 border-blue-500 hover:bg-blue-50 dark:bg-blue-400/10"
        >
          Back to Users
        </Button>
      </div>
    );
  }

  return (
    <div className="container mx-auto p-3 max-w-7xl min-h-screen  text-foreground">
      <Button
        variant="outline"
        onClick={() => router.push("/dashboard/users")}
        className="mb-6 text-blue-600 dark:text-blue-400 border-blue-500 hover:bg-blue-50 dark:bg-blue-400/10"
      >
        Back to Users
      </Button>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <Card className="shadow-lg bg-card border-border">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Total Orders
            </CardTitle>
            <ShoppingBag className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-foreground">
              {totalOrders}
            </div>
          </CardContent>
        </Card>
        <Card className="shadow-lg bg-card border-border">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Lifetime Value
            </CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-foreground">
              {formatCurrency(totalLTV)}
            </div>
          </CardContent>
        </Card>
        <Card className="shadow-lg bg-card border-border">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Average Order Value
            </CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-foreground">
              {formatCurrency(averageOrderValue)}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="shadow-lg bg-card border-border rounded-xl overflow-hidden mb-8">
        <CardHeader className="bg-muted p-6 border-b border-border">
          <CardTitle className="text-2xl font-bold tracking-tight text-foreground">
            User Profile
          </CardTitle>
          <CardDescription className="text-muted-foreground">
            Detailed information about the user and their account.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">User ID</p>
              <div className="flex items-center gap-2">
                <p className="font-mono text-foreground break-all">{user.id}</p>
                <Button variant="ghost" size="icon" onClick={handleCopyUserId}>
                  <Copy className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                </Button>
              </div>
            </div>
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Email</p>
              <p className="text-foreground font-medium">{user.email}</p>
            </div>
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Name</p>
              <p className="text-foreground font-medium">{user.name || "N/A"}</p>
            </div>
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Role</p>
              <p className="text-foreground font-medium capitalize">
                {formatRole(user.role)}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Created At</p>
              <p className="text-foreground font-medium">
                {new Date(user.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Updated At</p>
              <p className="text-foreground font-medium">
                {new Date(user.updatedAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="shadow-lg bg-card border-border rounded-xl overflow-hidden">
        <CardHeader className="bg-muted p-6 border-b border-border">
          <CardTitle className="text-2xl font-bold tracking-tight text-foreground">
            Order History
          </CardTitle>
          <CardDescription className="text-muted-foreground">
            A list of all past orders made by this user.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-6">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-muted">
                <TableRow className="border-border">
                  <TableHead className="w-[40px]"></TableHead>
                  <TableHead className="text-muted-foreground">Order ID</TableHead>
                  <TableHead className="text-muted-foreground">Total ($)</TableHead>
                  <TableHead className="text-muted-foreground">Status</TableHead>
                  <TableHead className="text-muted-foreground">
                    Shipping Address
                  </TableHead>
                  <TableHead className="text-muted-foreground">Created At</TableHead>
                  <TableHead className="text-right text-muted-foreground">
                    Actions
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {user.orders.length > 0 ? (
                  user.orders.map((order) => (
                    <>
                      <TableRow
                        key={order.id}
                        onClick={() => handleExpandOrder(order.id)}
                        className="cursor-pointer hover:bg-muted transition-colors border-border"
                      >
                        <TableCell>
                          <ChevronDown
                            className={`h-4 w-4 transform transition-transform text-blue-600 dark:text-blue-400 ${
                              expandedOrderId === order.id
                                ? "rotate-180"
                                : "rotate-0"
                            }`}
                          />
                        </TableCell>
                        <TableCell className="font-medium text-foreground">
                          {order.id.slice(0, 8)}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {formatCurrency(order.orderTotal)}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className="capitalize border-border text-muted-foreground"
                          >
                            {order.status.toLowerCase()}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {formatAddress(order.shippingAddress)}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {new Date(order.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                        </TableCell>
                        <TableCell className="text-right">
                          <Link href={`/dashboard/order/${order.id}`}>
                            <Button
                              variant="outline"
                              size="icon"
                              className="text-blue-600 dark:text-blue-400 border-blue-500 hover:bg-blue-50 dark:bg-blue-400/10"
                            >
                              <SquareArrowOutUpRight className="h-4 w-4" />
                            </Button>
                          </Link>
                        </TableCell>
                      </TableRow>
                      {expandedOrderId === order.id && (
                        <TableRow className="bg-background">
                          <TableCell colSpan={7}>
                            <div className="p-4 bg-card rounded-lg border border-border">
                              <h4 className="font-semibold text-lg mb-2 text-foreground">
                                Order Items
                              </h4>
                              <Table>
                                <TableHeader>
                                  <TableRow className="bg-muted">
                                    <TableHead className="text-muted-foreground">
                                      Product Name
                                    </TableHead>
                                    <TableHead className="text-muted-foreground">
                                      Quantity
                                    </TableHead>
                                    <TableHead className="text-muted-foreground">
                                      Price Paid
                                    </TableHead>
                                  </TableRow>
                                </TableHeader>
                                <TableBody>
                                  {order.items.map((item) => (
                                    <TableRow
                                      key={item.id}
                                      className="border-border"
                                    >
                                      <TableCell className="text-foreground">
                                        {item.productSnapshot.name}
                                      </TableCell>
                                      <TableCell className="text-muted-foreground">
                                        {item.quantity}
                                      </TableCell>
                                      <TableCell className="text-muted-foreground">
                                        {formatCurrency(item.pricePaid)}
                                      </TableCell>
                                    </TableRow>
                                  ))}
                                </TableBody>
                              </Table>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </>
                  ))
                ) : (
                  <TableRow>
                    <TableCell
                      colSpan={7}
                      className="text-center text-muted-foreground py-4"
                    >
                      No orders found.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          {totalOrders > 0 && (
            <div className="flex items-center justify-end space-x-2 py-4">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
                disabled={currentPage <= 1}
                className="text-blue-600 dark:text-blue-400 border-blue-500 hover:bg-blue-50 dark:bg-blue-400/10"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <div className="text-sm text-muted-foreground">
                Page {currentPage} of {totalPages}
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setCurrentPage((prev) => Math.min(prev + 1, totalPages))
                }
                disabled={currentPage >= totalPages}
                className="text-blue-600 dark:text-blue-400 border-blue-500 hover:bg-blue-50 dark:bg-blue-400/10"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
