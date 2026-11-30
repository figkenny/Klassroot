import { useQuery } from "@tanstack/react-query";
import { getEmployerDashboard } from "../endpoints/employer/dashboard_GET.schema";

export const useEmployerDashboard = () =>
  useQuery({ queryKey: ["employer", "dashboard"], queryFn: getEmployerDashboard });