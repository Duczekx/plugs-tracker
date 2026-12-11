"use client";
import styles from "./PlowCard.module.css";

type Counts = { zinc: number; orange: number };
type Props = {
  title: string; quantity: number; quantityLabel: string; unitLabel?: string;
  standardLabel: string; schwenkbockLabel: string; zincLabel: string; orangeLabel: string;
  standard: Counts; schwenkbock: Counts; onDelete?: () => void; deleteLabel?: string; deleteDisabled?: boolean;
};
export default function PlowCard(props: Props) {
  return <article className={styles.card}>
    <details>
      <summary className={styles.summary}>
        <span className={styles.title}>{props.title}</span>
        <span className={styles.quantity} aria-label={`${props.quantityLabel}: ${props.quantity}`}>{props.quantity}<small>{props.unitLabel}</small></span>
        <svg className={styles.chevron} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m5 7 5 5 5-5" /></svg>
      </summary>
      <div className={styles.detail}>
        <table><thead><tr><th /><th>{props.zincLabel}</th><th>{props.orangeLabel}</th></tr></thead>
          <tbody><tr><th scope="row">{props.standardLabel}</th><td>{props.standard.zinc}</td><td>{props.standard.orange}</td></tr>
            <tr><th scope="row">{props.schwenkbockLabel}</th><td>{props.schwenkbock.zinc}</td><td>{props.schwenkbock.orange}</td></tr></tbody>
        </table>
        {props.onDelete && <button className={styles.remove} type="button" onClick={props.onDelete} disabled={props.deleteDisabled}>{props.deleteLabel}</button>}
      </div>
    </details>
  </article>;
}
