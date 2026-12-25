/** Message under a field of an account form. The field points to it with aria-describedby. */
export function FieldError({ id, text }: { id: string; text?: string }) {
  return text ? <p id={id} role="alert" className="text-sm font-semibold leading-6 text-red-700 dark:text-red-300">{text}</p> : null;
}
