import { useState } from "react";
import { Helmet } from "react-helmet";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "../components/Button";
import { BrandMark } from "../components/BrandMark";
import { Input } from "../components/Input";
import { Skeleton } from "../components/Skeleton";
import { getClaim } from "../endpoints/claim_GET.schema";
import { postClaim } from "../endpoints/claim_POST.schema";
import { useAuth } from "../helpers/useAuth";
import styles from "./auth.module.css";

export default function ClaimPage() {
  const { token = "" } = useParams();
  const navigate = useNavigate();
  const { onLogin } = useAuth();
  const [password, setPassword] = useState("");

  const invite = useQuery({
    queryKey: ["claim", token],
    queryFn: () => getClaim(token),
    retry: false,
  });

  const claim = useMutation({
    mutationFn: postClaim,
    onSuccess: (r) => {
      onLogin(r.user);
      navigate("/dashboard");
    },
  });

  return (
    <div className={styles.wrap}>
      <Helmet>
        <title>Claim your account | Klassroot</title>
      </Helmet>
      <div className={styles.card}>
        <Link to="/" className={styles.brand}><BrandMark /></Link>
        {invite.isPending ? (
          <Skeleton style={{ height: 120 }} />
        ) : invite.error ? (
          <>
            <h1 className={styles.title}>Invite not found</h1>
            <p className={styles.alt}>{(invite.error as Error).message}</p>
            <p className={styles.alt}>
              Already have an account? <Link to="/login">Log in</Link>
            </p>
          </>
        ) : (
          <>
            <h1 className={styles.title}>Welcome, {invite.data.displayName}</h1>
            <p className={styles.alt}>
              Set a password to activate your account for <strong>{invite.data.email}</strong>.
            </p>
            <Input
              type="password"
              placeholder="Choose a password (8+ characters)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {claim.error && <p className={styles.alt}>{(claim.error as Error).message}</p>}
            <Button disabled={claim.isPending} onClick={() => claim.mutate({ token, password })}>
              Activate account
            </Button>
          </>
        )}
      </div>
    </div>
  );
}