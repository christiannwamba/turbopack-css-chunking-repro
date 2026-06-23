import styles from './Comp42.module.css'

// Small clean-pile leaf component. Server component by default.
export function Comp42() {
  return (
    <div className={styles.c42}>
      <span className="poc-c42">card 42</span>
    </div>
  )
}
