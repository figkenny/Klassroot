import { Helmet } from "react-helmet";
import { useNavigate, useParams } from "react-router-dom";
import { AppHeader } from "../components/AppHeader";
import { TutorProfileView } from "../components/TutorProfileView";
import styles from "./tutor.$id.module.css";

// A tutor's public profile (anyone signed in can open it). Course pages link here.
export default function TutorPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const tutorId = Number(id);
  return (
    <div className={styles.page}>
      <Helmet>
        <title>Tutor profile | Klassroot</title>
      </Helmet>
      <AppHeader />
      {Number.isInteger(tutorId) && tutorId > 0 ? (
        <TutorProfileView tutorId={tutorId} onBack={() => navigate(-1)} onOpenCourse={() => navigate("/dashboard")} />
      ) : (
        <p>Tutor not found.</p>
      )}
    </div>
  );
}