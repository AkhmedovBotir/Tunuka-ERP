declare module 'splitting' {
  export interface SplittingOptions {
    target?: string | Element | NodeList | Element[]
    by?: string
    key?: string | null
    matching?: string
    whitespace?: boolean
  }

  export interface SplittingResult {
    el: Element
    words?: HTMLElement[]
    chars?: HTMLElement[]
    lines?: HTMLElement[][]
  }

  export default function Splitting(options?: SplittingOptions): SplittingResult[]
}
