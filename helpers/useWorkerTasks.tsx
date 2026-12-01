import { useQuery } from "@tanstack/react-query";
import { getWorkerTasks } from "../endpoints/worker/tasks_GET.schema";

export const useWorkerTasks = () =>
  useQuery({ queryKey: ["worker", "tasks"], queryFn: getWorkerTasks });