import { useQuery } from "@tanstack/react-query";
import { getAdminOverview } from "../endpoints/admin/overview_GET.schema";

export const useAdminOverview = () =>
  useQuery({ queryKey: ["admin", "overview"], queryFn: getAdminOverview });