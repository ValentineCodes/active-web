/** The server decides: nobody else's money or a live offer may depend on the project. */
export function isProjectEditable(input: { is_editable?: boolean | null }): boolean {
  return input.is_editable === true;
}
