import { CalendarCheck } from "lucide-react";
import { isPaymentDay } from "../helpers/paymentDay";
import styles from "./PaymentDayNotice.module.css";

// Shown at the top of every withdrawal form.
export const PaymentDayNotice = () => {
  const today = isPaymentDay();
  return (
    <div className={`${styles.notice} ${today ? styles.today : ""}`} role="note">
      <CalendarCheck size={20} className={styles.icon} />
      <div>
        <strong className={styles.bold}>PAYMENTS ARE MADE EVERY FRIDAY.</strong>
        <p className={styles.text}>
          {today
            ? "Today is Friday, our payment day, so new withdrawal requests are closed until tomorrow. Requests made Saturday to Thursday are paid on Friday."
            : "Request a withdrawal any day from Saturday to Thursday and it will be paid on Friday. Friday itself is payment day, so requests are closed that day."}
        </p>
      </div>
    </div>
  );
};
