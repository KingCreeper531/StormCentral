/**
 * With this, what reads alerts knows what a civil emergency message orders. Whatever reads them imports it; a page's first
 * load asks for it only when there is such a message (feeds/alerts.ts). civil-orders.test.ts sees to it.
 */
import { knowOrders } from "./alerts";
import { civilOrder } from "./civil-orders";

const LEVEL = { ordered: 2, leave: 1, shelter: 1, lifted: 0 } as const;

knowOrders((event, headline, description) => {
  const order = civilOrder(event, headline, description);
  return order && { level: LEVEL[order.is], says: order.says, ...(order.is === "ordered" && { name: "Evacuation Ordered" }) };
});
