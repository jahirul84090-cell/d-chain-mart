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
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { orderNumber } from "@/lib/format";

export default function AdminUserDetailsPage() {
  const router = useRouter();
  const { userId } = useParams();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [expandedOrderId, setExpandedOrderId] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalOrders, setTotalOrders] = useState(0);
  const [stats, setStats] = useState({ lifetimeValue: 0, averageOrderValue: 0 });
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
        const { user, totalOrders, stats } = await response.json();
        setStats(stats);
        setUser(user);
        setTotalOrders(totalOrders);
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
  // Calculated by the server over all paid, non-cancelled orders.
  const totalLTV = stats.lifetimeValue;
  const averageOrderValue = stats.averageOrderValue;

  if (loading) {
    return (
      <div className="container mx-auto p-6 flex justify-center items-center min-h-screen bg-gray-50 dark:bg-gray-800/60">
        <Loader2 className="h-8 w-8 animate-spin text-blue-500" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="container mx-auto p-6 flex flex-col justify-center items-center min-h-screen bg-gray-50 dark:bg-gray-800/60 text-gray-800 dark:text-gray-200">
        <p className="text-gray-500 dark:text-gray-400 text-lg">User not found.</p>
        <Button
          variant="outline"
          onClick={() => router.push("/dashboard/users")}
          className="mt-4 text-blue-500 border-blue-500 hover:bg-blue-50"
        >
          Back to Users
        </Button>
      </div>
    );
  }

  return (
    <div className="container mx-auto p-3 max-w-7xl min-h-screen  text-gray-800 dark:text-gray-200">
      <ToastContainer position="bottom-right" />
      <Button
        variant="outline"
        onClick={() => router.push("/dashboard/users")}
        className="mb-6 text-blue-500 border-blue-500 hover:bg-blue-50"
      >
        Back to Users
      </Button>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <Card className="shadow-lg bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-gray-500 dark:text-gray-400">
              Total Orders
            </CardTitle>
            <ShoppingBag className="h-4 w-4 text-gray-500 dark:text-gray-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-gray-900 dark:text-gray-100">
              {totalOrders}
            </div>
          </CardContent>
        </Card>
        <Card className="shadow-lg bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-gray-500 dark:text-gray-400">
              Lifetime Value
            </CardTitle>
            <DollarSign className="h-4 w-4 text-gray-500 dark:text-gray-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-gray-900 dark:text-gray-100">
              {formatCurrency(totalLTV)}
            </div>
          </CardContent>
        </Card>
        <Card className="shadow-lg bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-gray-500 dark:text-gray-400">
              Average Order Value
            </CardTitle>
            <DollarSign className="h-4 w-4 text-gray-500 dark:text-gray-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-gray-900 dark:text-gray-100">
              {formatCurrency(averageOrderValue)}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="shadow-lg bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden mb-8">
        <CardHeader className="bg-gray-100 dark:bg-gray-800 p-6 border-b border-gray-200 dark:border-gray-700">
          <CardTitle className="text-2xl font-bold tracking-tight text-gray-900 dark:text-gray-100">
            User Profile
          </CardTitle>
          <CardDescription className="text-gray-500 dark:text-gray-400">
            Detailed information about the user and their account.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            <div className="space-y-1">
              <p className="text-sm text-gray-500 dark:text-gray-400">User ID</p>
              <div className="flex items-center gap-2">
                <p className="font-mono text-gray-800 dark:text-gray-200 break-all">{user.id}</p>
                <Button variant="ghost" size="icon" onClick={handleCopyUserId}>
                  <Copy className="h-4 w-4 text-blue-500" />
                </Button>
              </div>
            </div>
            <div className="space-y-1">
              <p className="text-sm text-gray-500 dark:text-gray-400">Email</p>
              <p className="text-gray-800 dark:text-gray-200 font-medium">{user.email}</p>
            </div>
            <div className="space-y-1">
              <p className="text-sm text-gray-500 dark:text-gray-400">Name</p>
              <p className="text-gray-800 dark:text-gray-200 font-medium">{user.name || "N/A"}</p>
            </div>
            <div className="space-y-1">
              <p className="text-sm text-gray-500 dark:text-gray-400">Role</p>
              <p className="text-gray-800 dark:text-gray-200 font-medium capitalize">
                {formatRole(user.role)}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-sm text-gray-500 dark:text-gray-400">Created At</p>
              <p className="text-gray-800 dark:text-gray-200 font-medium">
                {new Date(user.createdAt).toLocaleDateString()}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-sm text-gray-500 dark:text-gray-400">Updated At</p>
              <p className="text-gray-800 dark:text-gray-200 font-medium">
                {new Date(user.updatedAt).toLocaleDateString()}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="shadow-lg bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden">
        <CardHeader className="bg-gray-100 dark:bg-gray-800 p-6 border-b border-gray-200 dark:border-gray-700">
          <CardTitle className="text-2xl font-bold tracking-tight text-gray-900 dark:text-gray-100">
            Order History
          </CardTitle>
          <CardDescription className="text-gray-500 dark:text-gray-400">
            A list of all past orders made by this user.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-6">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-gray-100 dark:bg-gray-800">
                <TableRow className="border-gray-200 dark:border-gray-700">
                  <TableHead className="w-[40px]"></TableHead>
                  <TableHead className="text-gray-500 dark:text-gray-400">Order ID</TableHead>
                  <TableHead className="text-gray-500 dark:text-gray-400">Total</TableHead>
                  <TableHead className="text-gray-500 dark:text-gray-400">Status</TableHead>
                  <TableHead className="text-gray-500 dark:text-gray-400">
                    Shipping Address
                  </TableHead>
                  <TableHead className="text-gray-500 dark:text-gray-400">Created At</TableHead>
                  <TableHead className="text-right text-gray-500 dark:text-gray-400">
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
                        className="cursor-pointer hover:bg-gray-100 hover:dark:bg-gray-800 transition-colors border-gray-200 dark:border-gray-700"
                      >
                        <TableCell>
                          <ChevronDown
                            className={`h-4 w-4 transform transition-transform text-blue-500 ${
                              expandedOrderId === order.id
                                ? "rotate-180"
                                : "rotate-0"
                            }`}
                          />
                        </TableCell>
                        <TableCell className="font-medium text-gray-900 dark:text-gray-100">
                          {orderNumber(order.id)}
                        </TableCell>
                        <TableCell className="text-gray-700 dark:text-gray-300">
                          {formatCurrency(order.orderTotal)}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className="capitalize border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400"
                          >
                            {order.status.toLowerCase()}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-gray-700 dark:text-gray-300">
                          {formatAddress(order.shippingAddress)}
                        </TableCell>
                        <TableCell className="text-gray-700 dark:text-gray-300">
                          {new Date(order.createdAt).toLocaleDateString()}
                        </TableCell>
                        <TableCell className="text-right">
                          <Link href={`/dashboard/order/${order.id}`}>
                            <Button
                              variant="outline"
                              size="icon"
                              className="text-blue-500 border-blue-500 hover:bg-blue-50"
                            >
                              <SquareArrowOutUpRight className="h-4 w-4" />
                            </Button>
                          </Link>
                        </TableCell>
                      </TableRow>
                      {expandedOrderId === order.id && (
                        <TableRow className="bg-gray-50 dark:bg-gray-800/60">
                          <TableCell colSpan={7}>
                            <div className="p-4 bg-white dark:bg-gray-900 rounded-lg border border-gray-200 dark:border-gray-700">
                              <h4 className="font-semibold text-lg mb-2 text-gray-900 dark:text-gray-100">
                                Order Items
                              </h4>
                              <Table>
                                <TableHeader>
                                  <TableRow className="bg-gray-100 dark:bg-gray-800">
                                    <TableHead className="text-gray-500 dark:text-gray-400">
                                      Product Name
                                    </TableHead>
                                    <TableHead className="text-gray-500 dark:text-gray-400">
                                      Quantity
                                    </TableHead>
                                    <TableHead className="text-gray-500 dark:text-gray-400">
                                      Price Paid
                                    </TableHead>
                                  </TableRow>
                                </TableHeader>
                                <TableBody>
                                  {order.items.map((item) => (
                                    <TableRow
                                      key={item.id}
                                      className="border-gray-200 dark:border-gray-700"
                                    >
                                      <TableCell className="text-gray-900 dark:text-gray-100">
                                        {item.productSnapshot.name}
                                      </TableCell>
                                      <TableCell className="text-gray-700 dark:text-gray-300">
                                        {item.quantity}
                                      </TableCell>
                                      <TableCell className="text-gray-700 dark:text-gray-300">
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
                      className="text-center text-gray-500 dark:text-gray-400 py-4"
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
                className="text-blue-500 border-blue-500 hover:bg-blue-50"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <div className="text-sm text-gray-500 dark:text-gray-400">
                Page {currentPage} of {totalPages}
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setCurrentPage((prev) => Math.min(prev + 1, totalPages))
                }
                disabled={currentPage >= totalPages}
                className="text-blue-500 border-blue-500 hover:bg-blue-50"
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
