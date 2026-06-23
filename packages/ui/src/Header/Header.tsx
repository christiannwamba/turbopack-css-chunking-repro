import styles from './Header.module.css'

export function Header({ title }: { title?: string }) {
  return <header className={styles.header}><span className="poc-header">{title ?? 'Shop'}</span></header>
}
