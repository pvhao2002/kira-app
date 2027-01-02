"""Writes kira_affiliate.ipynb: one file that carries all of its code, so it can be opened in Colab or Kaggle from anywhere.

    python build.py          write it
    python build.py --check  fail when it is not what the sources say"""
import base64
import json
import sys
from pathlib import Path

HERE = Path(__file__).parent
TTS = HERE.parent / "kira-tts/src/kira_tts"
OUT = HERE / "kira_affiliate.ipynb"
SOURCES = {f"studio/{f.name}": f for f in sorted((HERE / "studio").glob("*.py"))} | {f"kira_tts/{n}.py": TTS / f"{n}.py" for n in ("audio", "video")}


def text(words: str) -> dict:
    return {"cell_type": "markdown", "metadata": {}, "source": words.strip("\n")}


def code(title: str, source: str, hidden: bool = False) -> dict:
    meta = {"cellView": "form", "_kg_hide-input": True, "jupyter": {"source_hidden": True}} if hidden else {}
    return {"cell_type": "code", "metadata": meta, "execution_count": None, "outputs": [], "source": f"#@title {title}\n{source.strip(chr(10))}"}


def sources() -> str:
    lines = ["import sys", "from pathlib import Path", "CODE = Path('/tmp/kira-code')", "FILES = {}"]
    for name, file in SOURCES.items():
        lines.append(f"FILES[{name!r}] = {literal(file.read_text('utf-8'))}")
    lines.append("FILES['kira_tts/__init__.py'] = ''")
    lines.append(f"FILES['kira_tts/fonts/OFL.txt'] = {literal((TTS / 'fonts/OFL.txt').read_text('utf-8'))}")
    lines.append("# The font of the captions, Be Vietnam Pro.")
    lines.append(f"FONT = '{base64.b64encode((TTS / 'fonts/BeVietnamPro-ExtraBold.ttf').read_bytes()).decode()}'")
    lines += ["for name, source in FILES.items():", "    (CODE / name).parent.mkdir(parents=True, exist_ok=True)", "    (CODE / name).write_text(source, 'utf-8')",
              "import base64", "(CODE / 'kira_tts/fonts/BeVietnamPro-ExtraBold.ttf').write_bytes(base64.b64decode(FONT))",
              "sys.path.insert(0, str(CODE))", "for name in [n for n in sys.modules if n.split('.')[0] in ('studio', 'kira_tts')]:", "    del sys.modules[name]",
              "print('Đã nạp mã nguồn.')"]
    return "\n".join(lines)


def literal(source: str) -> str:
    """Readable in the notebook: a raw string over many lines."""
    assert "'''" not in source and not source.endswith(("'", "\\"))
    return f"r'''{source}'''"


CELLS = lambda: [text("""
# Kira: video affiliate từ link và ảnh sản phẩm

Dán link, thêm vài ảnh sản phẩm, bấm **Run all**. Notebook tự xem ảnh, viết kịch bản và prompt, vẽ người mẫu đang **mặc / ăn / uống / ngồi review** sản phẩm, quay thành clip, làm nét, đọc lời tiếng Việt, gắn phụ đề, rồi xuất một video dọc **1080x1920**, ảnh bìa và bài đăng.

**Chạy ở đâu**

| | Google Colab | Kaggle |
|---|---|---|
| Bật GPU | Runtime > Change runtime type > **T4 GPU** | Session options > Accelerator > **GPU T4 x2** |
| Bật mạng | có sẵn | Session options > **Internet on** (phải xác minh số điện thoại) |
| Đưa ảnh vào | chạy ô 1, bấm *Choose files* | **Add Input > Upload** trước khi chạy, hoặc dán link ảnh vào ô 1 |
| Lần đầu mỗi phiên | tải khoảng 60 GB model (*Nháp nhanh*: 32 GB) | như bên trái |
| Tốc độ | 1 GPU | 2 GPU làm song song, nhanh gần gấp đôi |

**Trước khi dùng để bán hàng**
- Các model ở đây đều cho dùng thương mại: Qwen3.5, FLUX.2 klein 4B, Wan 2.2, RelayVSR, VieNeu (Apache 2.0), RIFE (MIT). Nhưng **điều khoản của Kaggle chỉ cho dùng máy của họ vào việc phi thương mại**: video để bán hàng thì làm trên Colab hoặc máy thuê.
- Chỉ dùng ảnh mặt của mày, hoặc của người đã đồng ý. Không có thì để trống, notebook tự vẽ một người không có thật.
- AI vẽ sản phẩm **gần giống**, không giống tuyệt đối, nhất là chữ nhỏ trên bao bì. Vì vậy có một cảnh luôn dùng ảnh thật. Xem kỹ trước khi đăng, sai thì vẽ lại cảnh đó ở ô 7.
- Khi đăng TikTok phải bật nhãn **Nội dung do AI tạo**. Người trong video không nói, lời đọc là thuyết minh.
"""), code("⚙️ Mã nguồn (cứ chạy, không cần đọc)", sources(), hidden=True), code("1. Sản phẩm: điền vào đây", """
LINK = "" #@param {type:"string"}
#@markdown Shopee, TikTok, Lazada thường không cho máy đọc trang. Điền tên và giá ở dưới thì luôn chắc ăn.
TEN = "" #@param {type:"string"}
GIA = "" #@param {type:"string"}
THONG_TIN = "" #@param {type:"string"}
#@markdown THONG_TIN: chất liệu, kích cỡ, điểm hay. Model chỉ được nói những gì có ở đây và trong ảnh.

ANH_SAN_PHAM = "" #@param {type:"string"}
#@markdown Link ảnh hoặc đường dẫn file, cách nhau bằng dấu phẩy. Để trống: Colab hỏi file, Kaggle lấy ảnh trong Input. Tốt nhất 2 tới 3 ảnh rõ, nền gọn.
ANH_NGUOI_MAU = "" #@param {type:"string"}
#@markdown Để trống thì AI vẽ người mẫu. Hoặc tải lên một file đặt tên bắt đầu bằng "nguoi".

KIEU = "Tự chọn" #@param ["Tự chọn", "Thử đồ", "Ăn", "Uống", "Ngồi review"]
SO_CANH = 5 #@param {type:"slider", min:3, max:8, step:1}
YEU_CAU_THEM = "" #@param {type:"string"}
GIONG_VAN = "gần gũi, vui vẻ" #@param {type:"string"}

GIONG_DOC = "Nữ miền Nam" #@param ["Nữ miền Nam", "Nam miền Nam", "Nữ miền Bắc", "Nam miền Bắc", "Nữ miền Trung", "Nam miền Trung"]
FILE_GIONG_CUA_TOI = "" #@param {type:"string"}
#@markdown Đường dẫn file ghi âm 5 tới 10 giây của chính mày, để đọc bằng giọng đó.
FILE_NHAC = "" #@param {type:"string"}
#@markdown Nhạc nền, chỉ dùng nhạc được phép. Để trống rồi thêm nhạc trong TikTok là an toàn nhất.

CHAT_LUONG = "Đẹp" #@param ["Đẹp", "Nháp nhanh"]
#@markdown Đẹp: Wan 2.2 14B rồi làm nét lên Full HD. Nháp nhanh: Wan 2.2 5B, để xem thử kịch bản.
CANH_ANH_THAT = True #@param {type:"boolean"}
CHU_GHI_AI = True #@param {type:"boolean"}
LUU_VAO_DRIVE = False #@param {type:"boolean"}
#@markdown Chỉ cho Colab: lưu từng bước vào Google Drive, mất kết nối thì chạy lại là làm tiếp.

from studio import comfy, ui
from studio.product import merge, read_link
from studio.studio import QUALITIES, Studio, slug
from studio.voice import Voice

san_pham, ghi_chu = read_link(LINK)
if ghi_chu: print("⚠️", ghi_chu)
MAY, KET_QUA = ui.places(slug(TEN or san_pham.name), LUU_VAO_DRIVE)
ui.check(MAY)
anh, nguoi = ui.photos(ANH_SAN_PHAM, MAY / "tai-len")
san_pham = merge(san_pham, TEN, GIA, THONG_TIN, anh)
if "engine" in globals(): engine.stop()
engine = comfy.Engine(MAY)
studio = Studio(KET_QUA, engine, Voice(MAY), CHAT_LUONG, show=ui.show)
studio.about(san_pham, ANH_NGUOI_MAU.strip() or nguoi)
print("Sản phẩm:", san_pham.name or "(chưa có tên)", "|", san_pham.price or "(chưa có giá)", "|", len(studio.photos), "ảnh")
for n, tam in enumerate(studio.photos, 1): ui.show(f"Ảnh {n}", tam)
"""), code("2. Cài đặt (lần đầu vài phút)", """
comfy.install(MAY)
studio.voice.install()
print("Cài xong.")
"""), code("3. Viết kịch bản và prompt", """
VIET_LAI = 0 #@param {type:"integer"}
#@markdown Không ưng kịch bản thì tăng số này lên 1 rồi chạy lại ô.
kich_ban = ui.Form(studio.write(KIEU, SO_CANH, YEU_CAU_THEM, GIONG_VAN, CANH_ANH_THAT, VIET_LAI))
"""), code("4. Đọc lời", """
from IPython.display import Audio, display
studio.script = kich_ban.value()  # những gì mày sửa trong ô ở trên
for canh, file in zip(studio.script.shots, studio.read(GIONG_DOC, FILE_GIONG_CUA_TOI.strip())):
    print(canh.line)
    display(Audio(str(file)))
"""), code("5. Vẽ ảnh từng cảnh", """
studio.script = kich_ban.value()
studio.read(GIONG_DOC, FILE_GIONG_CUA_TOI.strip())
studio.draw()
print("Xem ảnh ở trên. Cảnh nào sai thì sửa ở ô 7, đỡ tốn công quay.")
"""), code("6. Quay clip, làm nét, ghép video", """
studio.film()
studio.finish(FILE_NHAC.strip(), CHU_GHI_AI)
ui.deliver(KET_QUA)
"""), code("7. Làm lại một cảnh (khi chưa ưng)", """
CANH = 0 #@param {type:"integer"}
#@markdown Số cảnh cần làm lại. 0 là không làm gì.
LAM_LAI = "Ảnh" #@param ["Ảnh", "Clip"]
#@markdown Ảnh: vẽ lại ảnh rồi quay lại. Clip: giữ ảnh, chỉ quay lại.
DOI_NGUOI_MAU = False #@param {type:"boolean"}
#@markdown Sửa chữ trong kịch bản ở ô 3 rồi chạy ô này cũng được: chỉ phần bị sửa làm lại. Đổi người mẫu thì vẽ và quay lại hết.

if CANH or DOI_NGUOI_MAU or kich_ban.value() != studio.script:
    studio.script = kich_ban.value()
    if CANH: studio.redo(CANH, LAM_LAI)
    if DOI_NGUOI_MAU: studio.redo(0, "Ảnh")
    studio.read(GIONG_DOC, FILE_GIONG_CUA_TOI.strip())
    studio.draw()
    studio.film()
    studio.finish(FILE_NHAC.strip(), CHU_GHI_AI)
    ui.deliver(KET_QUA)
else:
    print("Không có gì cần làm lại.")
"""), code("8. Nhiều sản phẩm một lượt (không bắt buộc)", """
# Mỗi dòng một sản phẩm. Dùng chung kiểu, giọng, chất lượng đã chọn ở ô 1. Ví dụ:
# dict(link="https://...", ten="Trà đào", gia="45.000đ", thong_tin="chai 500ml", anh="https://.../1.jpg, https://.../2.jpg", kieu="Uống"),
DANH_SACH = [
]
for sp in DANH_SACH:
    try:
        trang, ghi_chu = read_link(sp.get("link", ""))
        trang = merge(trang, sp.get("ten", ""), sp.get("gia", ""), sp.get("thong_tin", ""), ui.listed(sp.get("anh", "")))
        cho = KET_QUA.parent / slug(trang.name)
        print("=====", trang.name, "->", cho)
        mot = Studio(cho, engine, studio.voice, CHAT_LUONG)
        mot.about(trang, ANH_NGUOI_MAU.strip() or nguoi)
        mot.write(sp.get("kieu", KIEU), SO_CANH, YEU_CAU_THEM, GIONG_VAN, CANH_ANH_THAT)
        mot.read(GIONG_DOC, FILE_GIONG_CUA_TOI.strip()); mot.draw(); mot.film(); mot.finish(FILE_NHAC.strip(), CHU_GHI_AI)
        ui.deliver(cho)
    except Exception as loi:  # một món hỏng không chặn các món sau
        print("Bỏ qua:", loi)
"""), text("""
## Khi gặp trục trặc

- **Chưa bật GPU**: làm theo bảng ở đầu, rồi Run all lại.
- **Card đồ hoạ hết bộ nhớ**: chọn *Nháp nhanh* ở ô 1. Nếu đang *Đẹp* mà vẫn lỗi, Restart session rồi Run all.
- **Mất kết nối giữa chừng**: những cảnh đã xong nằm trong thư mục `cac-buoc`. Còn phiên thì chạy lại là làm tiếp; Colab xoá phiên thì chỉ còn nếu đã bật LUU_VAO_DRIVE.
- **Tay hoặc sản phẩm bị méo**: ô 7, làm lại *Ảnh* của cảnh đó. Vẫn méo thì sửa dòng *Hình* ở ô 3 cho tư thế đơn giản hơn, ví dụ "holds the bottle with one hand at chest height".
- **Clip có miệng mấp máy**: ô 7, làm lại *Clip*.
"""), ]


def notebook() -> str:
    cells = [cell | {"id": f"kira-{n}", "source": cell["source"].splitlines(keepends=True)} for n, cell in enumerate(CELLS())]
    meta = {"kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"}, "language_info": {"name": "python"},
            "accelerator": "GPU", "colab": {"gpuType": "T4", "provenance": [], "toc_visible": True},
            "kaggle": {"accelerator": "nvidiaTeslaT4", "isGpuEnabled": True, "isInternetEnabled": True, "language": "python", "sourceType": "notebook"}}
    return json.dumps({"cells": cells, "metadata": meta, "nbformat": 4, "nbformat_minor": 5}, ensure_ascii=False, indent=1) + "\n"


if __name__ == "__main__":
    if "--check" in sys.argv:
        sys.exit(0 if OUT.exists() and OUT.read_text("utf-8") == notebook() else "kira_affiliate.ipynb is old: run python build.py")
    OUT.write_text(notebook(), "utf-8")
