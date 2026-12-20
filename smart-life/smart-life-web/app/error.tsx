'use client';

/** API down with nothing cached: say so plainly and let the reader retry (spec §3.2). */
export default function ErrorPage({reset}: {error: Error; reset: () => void}) {
  return (
    <div className="wrap measure py-16 font-sans">
      <h1 className="text-3xl font-bold">Trang đang tạm gián đoạn</h1>
      <p className="mt-3 text-muted">Máy chủ nội dung chưa phản hồi. Bạn thử lại sau ít phút.</p>
      <p className="mt-6"><button type="button" onClick={reset} className="btn-cta">Thử lại</button></p>
    </div>
  );
}
