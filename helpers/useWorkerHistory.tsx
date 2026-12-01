import { useQuery } from "@tanstack/react-query";
import { getWorkerHistory } from "../endpoints/worker/history_GET.schema";

export const useWorkerHistory = () =>
  useQuery({ queryKey: ["worker", "history"], queryFn: getWorkerHistory });