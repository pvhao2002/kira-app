import type { Person } from '../sim/passers';
import type { Regular } from '../sim/regulars';

/** How the player is told who speaks. */
export const CALLED: Record<Person | Regular, string> = {
  singer: 'Cô ca sĩ đường phố', bather: 'Cô gái đi bơi', model: 'Cô bạn tóc vàng',
  phone: 'Cô gái bấm điện thoại', 'ao dai': 'Cô gái áo dài', 'office man': 'Anh nhân viên', dress: 'Cô gái váy hoa', uncle: 'Chú trong xóm', vendor: 'Cô bán hàng', rider: 'Anh xe ôm',
  'sun jacket': 'Chị áo chống nắng', boy: 'Cậu bé', girl: 'Bé gái', tourist: 'Du khách', grandfather: 'Ông cụ', 'denim skirt': 'Cô gái chân váy', student: 'Bạn sinh viên', 'student girl': 'Bạn nữ sinh viên', 'office woman': 'Chị nhân viên',
};

const LINES: Record<Person | Regular, readonly string[]> = {
  singer: ['Bài tiếp theo mình tặng bạn nha!', 'Một, hai, ba… nghe rõ không mọi người?', 'Tối nào mình cũng hát ở đây đó.', 'Bạn muốn yêu cầu bài gì nè?'],
  bather: ['Trời này mà đi bơi là nhất!', 'Nhớ bôi kem chống nắng nha bạn.', 'Mình lấy nón rồi ra nước liền đây.', 'Xuống nước nhớ khởi động trước đó.'],
  model: ['Hello! Mình mới tới Việt Nam tuần trước.', 'Bánh mì ở đây ngon number one!', 'Bạn nói gì? Xe đông quá, mình nghe không rõ.', 'Mình đang đợi xe buýt đi chơi.'],
  phone: ['Suỵt, tôi đang quay story.', 'Chỗ này lên hình đẹp ghê luôn á!', 'Bạn chụp giùm mình một tấm được không?', 'Pin còn 3%, có quán nào cho sạc nhờ không ta?'],
  'ao dai': ['Mình đang chờ thợ chụp ảnh tới.', 'Mặc áo dài đi bộ mới thấy phố mình đẹp.', 'Nắng lên là chụp đẹp nhất đó bạn.', 'Chào bạn, đi dạo hả?'],
  'office man': ['Trễ họp rồi, chào nhé!', 'Trưa nay ăn gì đây ta?', 'Còn hai cái deadline nữa là được về.', 'Cà phê chưa uống mà đã hai giờ chiều.'],
  dress: ['Đi bộ một vòng mà quên luôn giờ về.', 'Có quán chè nào gần đây không bạn?', 'Hôm nay trời đẹp ghê ha.', 'Mình hẹn bạn ở góc đường, mà góc nào mới được?'],
  uncle: ['Đi đâu đó cháu? Uống ly trà đá đã.', 'Hồi xưa khúc này toàn xe đạp không à.', 'Qua đường nhớ ngó hai bên nghen.', 'Tụi nhỏ đua xe rần rần, chú nhìn mà chóng mặt.'],
  vendor: ['Mua mở hàng giùm cô đi con!', 'Nước mía mát lạnh đây, mười lăm ngàn một ly!', 'Bánh mì nóng giòn, ăn liền đi con!', 'Hai phần bớt cho năm ngàn nè!'],
  rider: ['Đi xe không bạn? Gần xa gì cũng chở.', 'Đợi khách từ sáng, mới được hai cuốc.', 'Kẹt xe thì có tui, hẻm nào tui cũng biết.', 'Cuốc này năm sao nha bạn ơi!'],
  'sun jacket': ['Nắng vầy không trùm kín là đen thui.', 'Chị chạy ra chợ chút rồi về nấu cơm.', 'Khẩu trang đâu em? Bụi lắm đó.', 'Rau hôm nay tươi mà rẻ nữa.'],
  boy: ['Anh chị chạy nhanh bằng con không?', 'Con được mười điểm toán đó!', 'Lớn lên con lái xe đua!', 'Mẹ con biểu đứng đây đợi.'],
  girl: ['Cho con xin một cây kem nha!', 'Cô chú đi đâu vậy ạ?', 'Con biết múa nè, coi không?', 'Con đếm được mười hai chiếc xe đỏ rồi!'],
  tourist: ['Xin chào! Phở ở đâu, please?', 'Cảm ơn! Very beautiful!', 'Qua đường ở đây khó quá, wow!', 'Cà phê sữa đá, number one!'],
  grandfather: ['Đi bộ mỗi ngày cho khỏe, cháu à.', 'Từ từ thôi, vội chi cho mệt.', 'Ông ở phố này năm mươi năm rồi đó.', 'Ngồi xuống đánh với ông ván cờ không?'],
  'denim skirt': ['Mình vừa thử một quán mới, ngon lắm!', 'Bạn biết shop nào sale không?', 'Đôi giày này đi bộ êm cực.', 'Tối nay ở đây có nhạc sống đó.'],
  student: ['Mai thi mà nay còn đi dạo, liều chưa!', 'Cuối tháng rồi, mì gói thôi bạn ơi.', 'Bạn học khoa nào vậy?', 'Xe buýt lại trễ nữa rồi.'],
  'student girl': ['Học nhóm xong tụi mình đi trà sữa.', 'Bạn ơi, thư viện đi hướng nào?', 'Ráng nốt tuần này là xong đồ án!', 'Có ai rớt thẻ sinh viên không ta?'],
  'office woman': ['Chị xuống mua ly cà phê rồi lên liền.', 'Hôm nay sếp vui, tranh thủ đi dạo chút.', 'Giày cao gót mà đi bộ thì thôi rồi.', 'Sáng thứ hai lúc nào cũng dài.'],
};

/** What everybody in a street may say of it. */
export const LOCAL: Record<string, readonly string[]> = {
  'nguyen-hue': ['Tối cuối tuần phố đi bộ này đông nghẹt luôn.', 'Đi thẳng là ra tới bờ sông đó.'],
  'dong-khoi': ['Nhà hát Thành phố ở ngay khúc trước kìa.', 'Nhà thờ Đức Bà đang được trùng tu đó bạn.'],
  'ben-thanh': ['Vô chợ Bến Thành nhớ trả giá nha.', 'Từ đây có metro đi Suối Tiên rồi đó.'],
  'bui-vien': ['Phố Tây mà, càng khuya càng vui.', 'Nhạc to vầy nói gì cũng phải la lên!'],
  'bach-dang': ['Ra bến mua vé buýt sông, có mười lăm ngàn.', 'Chiều đứng đây hóng gió sông là hết sảy.'],
  'ho-guom': ['Hồ Gươm có cụ rùa đấy, bạn biết chưa?', 'Cầu Thê Húc đẹp nhất là lúc sáng sớm.'],
  'pho-co': ['Đi hết ba mươi sáu phố phường là mỏi chân lắm đấy.', 'Chợ Đồng Xuân ngay phía trước thôi.'],
  'trang-tien': ['Đã ăn kem Tràng Tiền chưa bạn?', 'Nhà hát Lớn mà lên đèn thì đẹp lắm.'],
  'thanh-nien': ['Một bên Hồ Tây, một bên Trúc Bạch, gió mát nhỉ.', 'Vào chùa Trấn Quốc thắp nén hương đi.'],
  'phan-dinh-phung': ['Mùa sấu rụng lá, phố này vàng ươm.', 'Cửa Bắc còn nguyên vết đạn đại bác đấy.'],
  ute: ['Cổng UTE sáng nào cũng kẹt cứng.', 'Suối Tiên cuối tuần đông lắm nha.'],
  'thu-duc': ['Đi metro ra Bến Thành chừng nửa tiếng thôi.', 'Chợ Thủ Đức bán đồ ăn ngon lắm đó.'],
  'tan-son-nhat': ['Ra sân bay thì nhớ đi sớm, kẹt dữ lắm.', 'Tối ra cầu Ánh Sao ngắm hồ nha.'],
  'thai-van-lung': ['Hẻm này toàn quán Nhật, ramen ngon cực.', 'Đèn lồng đỏ lên là phố như bên Tokyo.'],
  'tran-duy-hung': ['Đường này to mà giờ tan tầm vẫn tắc nhé.', 'Trung tâm Hội nghị ở cuối đường kia kìa.'],
  'ho-tay': ['Đi một vòng Hồ Tây là hơn mười lăm cây số đấy.', 'Bánh tôm Hồ Tây nóng giòn, thử đi bạn.'],
  'ha-giang': ['Mùa này hoa tam giác mạch đẹp lắm.', 'Lên Mã Pí Lèng nhìn xuống sông Nho Quế nhé.'],
  'chua-chan': ['Leo núi Chứa Chan nhớ mang nhiều nước nha.', 'Xuân Lộc có chôm chôm, sầu riêng ngon lắm.'],
  uit: ['Dân công nghệ mà, tới giờ còn fix bug.', 'KTX khu B lên dốc, đi bộ là khỏe chân.'],
  prenn: ['Lên tới Đà Lạt là lạnh, có áo khoác chưa?', 'Thác Datanla có máng trượt vui lắm.'],
  'lang-dai-hoc': ['Hồ Đá đẹp nhưng đừng xuống tắm nha.', 'Cơm tấm Hồ Đá rẻ mà no căng.'],
  'ben-thanh-ba-son': ['Đi bộ hết Nguyễn Huệ là tới bờ sông.', 'Tối lên cầu Ba Son ngắm thành phố là mê luôn.'],
};

/** The `n`th thing they have to say: about the place every third time. */
export function lineFor(who: Person | Regular, street: string, n: number): string {
  const here = who === 'tourist' || who === 'model' ? undefined : LOCAL[street];
  if (here && n % 3 === 1) return here[Math.floor(n / 3) % here.length];
  const own = LINES[who];
  return own[n % own.length];
}
