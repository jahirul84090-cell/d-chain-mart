// Who a campaign goes to.
//
// Every audience below is filtered through the same base rules, so there is
// exactly one answer to "may we email this person" and no screen can work
// around it:
//   - staff accounts are not customers and are never included
//   - a blocked account is never emailed
//   - a customer who unsubscribed is never emailed again
//   - an address has to exist
//
// Transactional email (orders, invoices, OTP) does not come through here. A
// customer who opts out of marketing still gets the receipt for what they
// bought, which is what they would expect and what the law expects too.

import { STAFF_ROLES } from "../authCheck";

export const AUDIENCES = [
  {
    value: "all",
    label: "Every customer",
    description: "Everyone with an account who has not unsubscribed",
  },
  {
    value: "buyers",
    label: "Customers who have ordered",
    description: "At least one order, in any state",
  },
  {
    value: "delivered",
    label: "Customers with a delivered order",
    description: "People a purchase actually reached",
  },
  {
    value: "never-ordered",
    label: "Customers who never ordered",
    description: "Signed up but never bought anything",
  },
  {
    value: "unpaid",
    label: "Customers with an unpaid order",
    description: "An order still waiting to be paid for, not cancelled",
  },
];

export const AUDIENCE_VALUES = AUDIENCES.map((item) => item.value);

export const audienceLabel = (value) =>
  AUDIENCES.find((item) => item.value === value)?.label || value;

// Applied to every audience, with no way to opt out of them.
const BASE = {
  role: { notIn: STAFF_ROLES },
  isBlocked: false,
  marketingOptOutAt: null,
  NOT: { email: "" },
};

/** The Prisma `where` for one audience. Unknown values fall back to none. */
export function audienceWhere(audience) {
  switch (audience) {
    case "all":
      return BASE;

    case "buyers":
      return { ...BASE, orders: { some: {} } };

    case "delivered":
      return { ...BASE, orders: { some: { status: "DELIVERED" } } };

    case "never-ordered":
      return { ...BASE, orders: { none: {} } };

    case "unpaid":
      return {
        ...BASE,
        orders: { some: { isPaid: false, status: { notIn: ["CANCELLED"] } } },
      };

    default:
      // Not a known audience: match nobody rather than everybody.
      return { ...BASE, id: "__none__" };
  }
}
