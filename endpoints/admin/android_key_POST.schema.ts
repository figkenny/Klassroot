import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ password: z.string().min(1, "Enter your admin password").max(200) });
export type InputType = z.infer<typeof schema>;
export type OutputType = {
  keystoreBase64: string;
  storePassword: string;
  keyPassword: string;
  alias: string;
  packageName: string;
  fingerprint: string;
};
export const postAndroidKey = (body: InputType) => apiCall<OutputType>("POST", "admin/android_key", schema.parse(body));