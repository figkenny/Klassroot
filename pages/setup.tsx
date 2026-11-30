import { useState } from "react";
import { Helmet } from "react-helmet";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "../components/Button";
import { BrandMark } from "../components/BrandMark";
import { Input } from "../components/Input";
import { postSetup } from "../endpoints/setup_POST.schema";
import { AUTH_QUERY_KEY } from "../helpers/useAuth";
import styles from "./auth.module.css";

export default function SetupPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [key, setKey] = useState("");

  const setup = useMutation({
    mutationFn: postSetup,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: AUTH_QUERY_KEY });
      await qc.invalidateQueries({ queryKey: ["me"] });
      navigate("/admin");
    },
  });

  return (
    <div className={styles.wrap}>
      <Helmet>
        <title>Owner setup | Klassroot</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <div className={styles.card}>
        <span className={styles.brand}><BrandMark /></span>
        <h1 className={styles.title}>Owner setup</h1>
        <p className={styles.alt}>
          Enter the admin setup key you chose to make this account the admin. This only works once.
        </p>
        <Input
          type="password"
          placeholder="Admin setup key"
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
        {setup.error && <p className={styles.alt}>{(setup.error as Error).message}</p>}
        <Button disabled={setup.isPending} onClick={() => setup.mutate({ setupKey: key })}>
          Make me admin
        </Button>
      </div>
    </div>
  );
}