// wrangler นำเข้าไฟล์ .txt เป็นสตริง (Text module)
declare module '*.txt' {
  const text: string;
  export default text;
}
