// How a complaint's status is shown to people.
export const ticketStatusLabel = (status: string): string =>
  status === "resolved" ? "Resolved" : status === "in_progress" ? "Being handled" : "Received";

export const ticketStatusVariant = (status: string): "success" | "warning" | "secondary" =>
  status === "resolved" ? "success" : status === "in_progress" ? "secondary" : "warning";
