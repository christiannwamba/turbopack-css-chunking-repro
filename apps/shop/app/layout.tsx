import './global.css'

export const metadata = { title: 'CSS perf lab' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <nav>
          <a href="/plp">/plp</a>
          <a href="/help">/help</a>
          <a href="/pdp">/pdp</a>
          <a href="/account">/account</a>
          <a href="/checkout">/checkout</a>
        </nav>
        {children}
      </body>
    </html>
  )
}
