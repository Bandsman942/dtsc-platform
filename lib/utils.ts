import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

/** The DTSC roles of app/globals.css: without them, `text-title` would be read as a colour and drop `text-dtsc-ink`. */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["display", "title", "heading", "lead", "body", "meta", "caption"],
      radius: ["control", "group", "sheet"],
      shadow: ["floating", "sheet"],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
