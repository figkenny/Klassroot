import { useQuery } from "@tanstack/react-query";
import { getPendingReviews } from "../endpoints/review/pending_GET.schema";

export const usePendingReviews = () =>
  useQuery({ queryKey: ["review", "pending"], queryFn: getPendingReviews });