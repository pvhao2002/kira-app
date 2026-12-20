import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="wrap measure py-16 font-sans">
      <h1 className="text-3xl font-bold">Không tìm thấy trang</h1>
      <p className="mt-3 text-muted">Trang này không tồn tại hoặc chưa được công khai. Đường dẫn có thể đã đổi.</p>
      <p className="mt-6"><Link href="/" className="btn-cta">Về trang chủ</Link></p>
    </div>
  );
}
