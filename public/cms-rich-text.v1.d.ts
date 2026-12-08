export function isRichText(value: string): boolean;
export function richTextMarkup(value: string, inline?: boolean): string;
export function createRichTextEditor(id: string, label: string, value: string, onChange: (value: string) => void): {
  element: HTMLDivElement;
  setValue(value: string): void;
};
