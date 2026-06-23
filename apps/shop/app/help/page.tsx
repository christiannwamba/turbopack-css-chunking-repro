import { Header } from '@repo/ui/header'
import { Comp00 } from '@repo/ui/comp00'
import { Comp01 } from '@repo/ui/comp01'
import { Comp02 } from '@repo/ui/comp02'
import { Comp03 } from '@repo/ui/comp03'
import { Comp04 } from '@repo/ui/comp04'
import { Comp05 } from '@repo/ui/comp05'
import { Comp06 } from '@repo/ui/comp06'
import { Comp07 } from '@repo/ui/comp07'
import { Comp08 } from '@repo/ui/comp08'
import { Comp09 } from '@repo/ui/comp09'

export default function Page() {
  return (
    <main>
      <Header title="help" />
      <h1>/help</h1>
      <div className="grid">
        <Comp00 />
        <Comp01 />
        <Comp02 />
        <Comp03 />
        <Comp04 />
        <Comp05 />
        <Comp06 />
        <Comp07 />
        <Comp08 />
        <Comp09 />
      </div>
    </main>
  )
}
