import { useQuery } from "@tanstack/react-query";
import { getMe } from "../endpoints/me_GET.schema";

export const useMe = () => useQuery({ queryKey: ["me"], queryFn: getMe });