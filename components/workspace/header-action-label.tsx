/** The whole action from a tablet up, its first word on a phone so that the title stays readable, and only the icon on the narrowest screens. The button carries the whole action as its name. */
export function HeaderActionLabel({ label }: { label: string }) {
  return <><span className="max-sm:hidden">{label}</span><span aria-hidden="true" className="max-[374px]:hidden sm:hidden">{label.split(" ")[0]}</span></>;
}
