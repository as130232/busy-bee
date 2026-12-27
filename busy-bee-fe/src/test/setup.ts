import '@testing-library/jest-dom/vitest'
import { JSDOM } from 'jsdom'

// Node 26 在未指定 --localstorage-file 時仍宣告空的 localStorage，蓋掉 Vitest 注入的瀏覽器實作。
if (!globalThis.localStorage) {
  const { localStorage } = new JSDOM('', { url: 'https://busybee.test' }).window
  Object.defineProperty(globalThis, 'localStorage', { value: localStorage, configurable: true })
}
