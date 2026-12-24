/// <reference types="vite/client" />
declare module 'mammoth/mammoth.browser' {
  const mammoth: {
    convertToHtml(input: { arrayBuffer: ArrayBuffer }, options?: object): Promise<{ value: string }>;
    images: { imgElement(f: () => Promise<{ src: string }>): unknown };
  };
  export default mammoth;
}
