// Projects shown in the portfolio's "Projects" section. Every fact here comes from the module's README,
// AGENTS.override.md, docs or package files in this monorepo. Edit this file only; the page renders from it.
// Names and technologies are plain strings; every sentence needs `en` and `vi`.

import {Text} from '../../services/language.service';

export interface DiagramNode {
  name: Text;
  detail?: Text;
}

/** One row of the architecture diagram. Rows are drawn top to bottom with an arrow between them. */
export interface DiagramLayer {
  /** Caption above the row, e.g. the place these nodes run in. */
  title?: Text;
  /** Label on the arrow coming into this row from the row above (e.g. the protocol). */
  via?: Text;
  nodes: DiagramNode[];
}

export interface Project {
  id: string;
  name: string;
  /** Shown first, with its description and stack visible. */
  featured?: boolean;
  tagline: Text;
  description: Text;
  diagram: DiagramLayer[];
  stack: Text[];
  features: Text[];
  /** Optional "why it is hard" notes, shown before the architecture. */
  challenges?: {title: Text; text: Text}[];
  /** Optional rewrite story, shown after the architecture. */
  migration?: ProjectMigration;
}

export interface ProjectMigration {
  from: string;
  to: string;
  points: Text[];
  /** Side-by-side diagrams of the part that changed, drawn like `Project.diagram`. */
  before: DiagramLayer[];
  after: DiagramLayer[];
}

export const PROJECTS: Project[] = [
  {
    id: 'kira-crawl',
    name: 'Kira Crawl',
    featured: true,
    tagline: {
      en: 'Distributed crawler for live sports data',
      vi: 'Hệ thống phân tán thu thập dữ liệu thể thao trực tiếp',
    },
    description: {
      en: 'Collects match lists and per-match detail data from a large live-score website. A scheduler publishes '
        + 'crawl jobs to RabbitMQ, horizontally scaled workers fetch the data through warm browser sessions, and '
        + 'the results land in MySQL.',
      vi: 'Thu thập danh sách trận đấu và dữ liệu chi tiết từng trận từ một trang tỉ số trực tiếp lớn. Bộ lập lịch gửi '
        + 'tác vụ vào RabbitMQ, các worker mở rộng theo chiều ngang lấy dữ liệu qua phiên trình duyệt được giữ sẵn, '
        + 'và kết quả được lưu vào MySQL.',
    },
    challenges: [
      {
        title: {en: 'A binary API', vi: 'API nhị phân'},
        text: {
          en: 'The source answers in binary Protocol Buffers, not JSON. Every response is decoded in-process with '
            + 'its protobuf schema.',
          vi: 'Nguồn dữ liệu trả về Protocol Buffers dạng nhị phân, không phải JSON. Mỗi phản hồi được giải mã ngay '
            + 'trong tiến trình bằng schema protobuf tương ứng.',
        },
      },
      {
        title: {en: 'Chromium is heavy', vi: 'Chromium tốn tài nguyên'},
        text: {
          en: 'Every worker runs Playwright with a full Chromium, so each one gets its own EC2 instance: t3.small or '
            + 'larger, and 4 GB of RAM once Portainer runs beside it.',
          vi: 'Mỗi worker chạy Playwright với Chromium đầy đủ, nên cần một máy EC2 riêng: từ t3.small trở lên, và 4 GB '
            + 'RAM khi chạy cùng Portainer.',
        },
      },
      {
        title: {en: 'One thread per browser', vi: 'Mỗi trình duyệt một luồng'},
        text: {
          en: 'Playwright for Java is not thread-safe, so each browser lane owns a dedicated driver thread and runs '
            + 'its requests one at a time.',
          vi: 'Playwright cho Java không an toàn đa luồng, nên mỗi làn trình duyệt có một luồng điều khiển riêng và xử '
            + 'lý lần lượt từng yêu cầu.',
        },
      },
      {
        title: {en: 'Failures mid-crawl', vi: 'Lỗi giữa chừng'},
        text: {
          en: 'Any call can be refused or rate-limited. Each one is a hard stop with a domain error code, never a '
            + 'blind retry, and captchas are never solved automatically.',
          vi: 'Bất kỳ lệnh gọi nào cũng có thể bị từ chối hoặc giới hạn tần suất. Mỗi trường hợp đều dừng hẳn kèm mã lỗi '
            + 'nghiệp vụ, không thử lại mù quáng, và không bao giờ tự động giải captcha.',
        },
      },
    ],
    diagram: [
      {
        nodes: [
          {name: 'kira-producer', detail: {en: 'Spring Boot scheduler', vi: 'bộ lập lịch Spring Boot'}},
          {
            name: 'kira-data-manager',
            detail: {en: 'crawl dates · failures · requeue', vi: 'ngày thu thập · lỗi · đưa lại vào hàng đợi'},
          },
        ],
      },
      {
        via: {en: 'publish jobs', vi: 'gửi tác vụ'},
        nodes: [{name: 'RabbitMQ', detail: 'crawl_exchange · crawlByDate · event'}],
      },
      {
        via: {en: 'consume (redelivery-safe)', vi: 'nhận tác vụ (an toàn khi gửi lại)'},
        nodes: [
          {name: 'kira-queue workers', detail: {en: 'Docker · several EC2 instances', vi: 'Docker · nhiều máy EC2'}},
        ],
      },
      {
        nodes: [
          {
            name: {en: 'Warm browser lanes', vi: 'Các làn trình duyệt giữ sẵn'},
            detail: {
              en: '1 match-list lane + up to 5 detail lanes',
              vi: '1 làn danh sách trận + tối đa 5 làn chi tiết',
            },
          },
        ],
      },
      {
        via: 'in-page fetch()',
        nodes: [
          {name: {en: 'Live-score website', vi: 'Trang tỉ số trực tiếp'}, detail: 'Protocol Buffers API'},
        ],
      },
      {
        via: {en: 'decoded in-process', vi: 'giải mã trong tiến trình'},
        nodes: [
          {name: 'MySQL 8', detail: {en: 'shared schema: kira-schema', vi: 'schema dùng chung: kira-schema'}},
          {name: 'kira-gateway', detail: {en: 'crawl callbacks', vi: 'nhận callback thu thập'}},
        ],
      },
    ],
    stack: ['Java 21', 'Spring Boot', 'Playwright', {en: 'Virtual threads', vi: 'Virtual thread'}, 'RabbitMQ',
      'MySQL 8', 'Protocol Buffers', 'Docker', 'AWS EC2', 'Node.js 22'],
    features: [
      {
        en: 'Warm browser lanes stay open and reuse one session instead of navigating per request',
        vi: 'Các làn trình duyệt được giữ mở và dùng lại một phiên thay vì tải trang cho từng yêu cầu',
      },
      {
        en: 'One lane for match lists plus up to 5 parallel lanes for per-match detail',
        vi: 'Một làn cho danh sách trận và tối đa 5 làn song song cho chi tiết từng trận',
      },
      {en: 'Lean network: images, fonts and media are blocked', vi: 'Tiết kiệm băng thông: chặn ảnh, font và media'},
      {
        en: 'HTTP handlers run on Java virtual threads and hand browser calls to each lane’s driver thread',
        vi: 'Bộ xử lý HTTP chạy trên virtual thread của Java và chuyển lệnh trình duyệt cho luồng điều khiển của từng làn',
      },
      {
        en: 'Redelivery-safe consumers: each message is acked after its handler settles',
        vi: 'Consumer an toàn khi gửi lại: mỗi message chỉ được ack sau khi xử lý xong',
      },
      {
        en: 'Browser-extension variant with a shared rate limiter (default 1 request per second)',
        vi: 'Phiên bản tiện ích trình duyệt với bộ giới hạn tần suất dùng chung (mặc định 1 yêu cầu mỗi giây)',
      },
    ],
    migration: {
      from: 'Java 21',
      to: 'Node.js 22',
      points: [
        {
          en: 'Playwright for Java drives a bundled Node.js process: JVM → Node driver → browser becomes Node → browser',
          vi: 'Playwright cho Java điều khiển một tiến trình Node.js đi kèm: JVM → Node driver → trình duyệt nay chỉ còn '
            + 'Node → trình duyệt',
        },
        {
          en: 'One persistent browser context per lane, and a promise-chain mutex instead of driver threads',
          vi: 'Mỗi làn một browser context lâu dài, và mutex bằng chuỗi promise thay cho luồng điều khiển',
        },
        {
          en: 'Same queue names, message payloads and database writes as v1, so both versions can run side by side',
          vi: 'Giữ nguyên tên hàng đợi, nội dung message và cách ghi cơ sở dữ liệu như v1, nên hai phiên bản có thể chạy '
            + 'song song',
        },
        {
          en: 'Plain ESM JavaScript with no build step; node --test runs against fake pages, database and AMQP',
          vi: 'JavaScript ESM thuần, không cần bước build; node --test chạy với trang, cơ sở dữ liệu và AMQP giả lập',
        },
      ],
      before: [
        {nodes: [{name: 'kira-queue', detail: 'Java 21 · Spring Boot'}]},
        {
          via: 'Playwright for Java',
          nodes: [{name: 'Node.js driver', detail: {en: 'bundled subprocess', vi: 'tiến trình con đi kèm'}}],
        },
        {nodes: [{name: 'Chromium', detail: {en: 'driver thread per lane', vi: 'mỗi làn một luồng điều khiển'}}]},
      ],
      after: [
        {nodes: [{name: 'kira-queue-v2', detail: 'Node.js 22 · ESM'}]},
        {
          nodes: [{name: 'Chromium', detail: {en: 'persistent context per lane', vi: 'mỗi làn một context lâu dài'}}],
        },
      ],
    },
  },
  {
    id: 'kira-bank',
    name: 'Kira Life',
    featured: true,
    tagline: {
      en: 'Personal finance, health and travel manager',
      vi: 'Quản lý tài chính cá nhân, sức khỏe và du lịch',
    },
    description: {
      en: 'Manages credit cards, statements, payments and investment account history imported from images by AI, '
        + 'plus Health, Travel and Personal modules. One modular-monolith API serves web, mobile and desktop '
        + 'clients.',
      vi: 'Quản lý thẻ tín dụng, sao kê, thanh toán và lịch sử tài khoản đầu tư do AI đọc từ ảnh, cùng các phân hệ Sức '
        + 'khỏe, Du lịch và Cá nhân. Một API dạng modular monolith phục vụ web, di động và máy tính.',
    },
    diagram: [
      {
        nodes: [
          {name: 'kira-bank-ui', detail: 'Angular 22'},
          {name: 'kira-life-mobile', detail: 'Expo / React Native'},
          {name: 'Desktop', detail: 'Tauri v2 · Go + Fyne'},
        ],
      },
      {
        via: '/api/v1 · JWT',
        nodes: [{name: 'kira-bank-service', detail: 'Spring Boot modular monolith'}],
      },
      {
        nodes: [
          {name: 'MySQL 8', detail: 'Flyway'},
          {
            name: 'Cloudflare Workers AI',
            detail: {en: 'image reading, failover', vi: 'đọc ảnh, tự chuyển dự phòng'},
          },
          {name: 'Cloudflare R2', detail: {en: 'attachments', vi: 'tệp đính kèm'}},
        ],
      },
    ],
    stack: ['Java 25', 'Spring Boot 3.5', 'Spring Security / JWT', 'JPA', 'Flyway', 'MySQL 8', 'OpenAPI',
      'Angular 22', 'Chart.js', 'Expo', 'React Native', 'Tauri v2', 'Go + Fyne', 'Cloudflare Workers AI',
      'Cloudflare R2'],
    features: [
      {
        en: 'Credit cards, statements, payments and a credit card dashboard',
        vi: 'Thẻ tín dụng, sao kê, thanh toán và bảng tổng quan thẻ',
      },
      {
        en: 'AI reads statement images; the user reviews and confirms before anything is saved',
        vi: 'AI đọc ảnh sao kê; người dùng kiểm tra và xác nhận trước khi lưu',
      },
      {
        en: 'Card recommendation by MCC and amount, plus cashback progress',
        vi: 'Gợi ý thẻ theo MCC và số tiền, kèm tiến độ hoàn tiền',
      },
      {
        en: 'Investment account profiles with transaction history imported from images',
        vi: 'Hồ sơ tài khoản đầu tư với lịch sử giao dịch nhập từ ảnh',
      },
      {
        en: 'Health: body profile, BMI, calorie target, AI-drafted meal and workout plans, journal',
        vi: 'Sức khỏe: hồ sơ cơ thể, BMI, mục tiêu calo, thực đơn và lịch tập do AI soạn nháp, nhật ký',
      },
      {
        en: 'Travel: trips, itinerary, packing checklist, group cost split, bookings, map, countdown',
        vi: 'Du lịch: chuyến đi, lịch trình, danh sách hành lý, chia tiền nhóm, đặt chỗ, bản đồ, đếm ngược',
      },
      {
        en: 'Personal: karaoke favourites and a job application tracker',
        vi: 'Cá nhân: bài karaoke yêu thích và theo dõi hồ sơ ứng tuyển',
      },
      {
        en: 'Admin-managed Cloudflare accounts with Workers AI failover',
        vi: 'Quản trị viên quản lý các tài khoản Cloudflare, Workers AI tự chuyển dự phòng',
      },
    ],
  },
  {
    id: 'farm-market',
    name: 'Kira Farm',
    featured: true,
    tagline: {en: 'Multi-branch e-commerce for a farm', vi: 'Thương mại điện tử nhiều chi nhánh cho trang trại'},
    description: {
      en: 'An online shop for a farm business selling eggs, animal feed, breeding stock and blog content. Customers '
        + 'order from the nearest branch; staff and admins manage orders, stock and promotions per branch.',
      vi: 'Cửa hàng trực tuyến cho trang trại bán trứng, thức ăn chăn nuôi, con giống và có trang blog. Khách đặt hàng từ '
        + 'chi nhánh gần nhất; nhân viên và quản trị viên quản lý đơn hàng, tồn kho và khuyến mãi theo từng chi nhánh.',
    },
    diagram: [
      {
        nodes: [
          {name: 'farm-market-ui', detail: {en: 'Angular 22 · shop + admin', vi: 'Angular 22 · cửa hàng + quản trị'}},
          {name: {en: 'Admin desktop', vi: 'Ứng dụng quản trị'}, detail: 'Tauri v2'},
        ],
      },
      {
        via: '/api/v1 · JWT + TOTP',
        nodes: [{name: 'farm-market-service', detail: 'Spring Boot modular monolith'}],
      },
      {
        nodes: [
          {name: 'MySQL 8', detail: 'Flyway'},
          {
            name: {en: 'Local disk', vi: 'Ổ đĩa cục bộ'},
            detail: {en: 'product and review images', vi: 'ảnh sản phẩm và đánh giá'},
          },
          {name: 'VietQR', detail: {en: 'bank transfer QR image', vi: 'ảnh QR chuyển khoản'}},
        ],
      },
    ],
    stack: ['Java 25', 'Spring Boot 3.5', 'Spring Security / JWT', 'JPA', 'Flyway', 'MySQL 8', 'OpenAPI',
      'Angular 22', 'Signals', 'Tauri v2', 'Testcontainers'],
    features: [
      {
        en: 'Product catalog, checkout and customer account (orders, addresses, wishlist, reviews)',
        vi: 'Danh mục sản phẩm, thanh toán và tài khoản khách hàng (đơn hàng, địa chỉ, yêu thích, đánh giá)',
      },
      {
        en: 'Loyalty points (1 point = 100đ) with configurable rewards; cancelling an order refunds points and '
          + 'vouchers',
        vi: 'Điểm thưởng (1 điểm = 100đ) với phần thưởng tùy chỉnh; hủy đơn sẽ hoàn lại điểm và voucher',
      },
      {
        en: 'Admin: dashboard, orders, products, inventory, customers, promotions, branches and branch theme colors',
        vi: 'Quản trị: tổng quan, đơn hàng, sản phẩm, tồn kho, khách hàng, khuyến mãi, chi nhánh và màu giao diện từng '
          + 'chi nhánh',
      },
      {
        en: 'Roles: customer, staff (own branch only), manager, admin',
        vi: 'Vai trò: khách hàng, nhân viên (chỉ chi nhánh của mình), quản lý, quản trị viên',
      },
      {
        en: 'Real TOTP second factor for staff, managers and admins',
        vi: 'Xác thực hai lớp TOTP cho nhân viên, quản lý và quản trị viên',
      },
      {
        en: 'COD and VietQR bank transfer, with staff confirming payments',
        vi: 'COD và chuyển khoản VietQR, nhân viên xác nhận thanh toán',
      },
      {
        en: 'Password reset and image upload checked by magic bytes',
        vi: 'Đặt lại mật khẩu, và tải ảnh lên có kiểm tra định dạng bằng magic byte',
      },
    ],
  },
  {
    id: 'kira-news-247',
    name: 'Kira News 247',
    tagline: {
      en: 'Vietnamese news site with AI-drafted articles',
      vi: 'Trang tin tức tiếng Việt với bài viết do AI soạn nháp',
    },
    description: {
      en: 'A Vietnamese news website. An AI agent (ChatGPT Codex with computer use) writes drafts every day through '
        + 'the admin pages; the owner approves them or leaves comments for the AI to fix.',
      vi: 'Một trang tin tức tiếng Việt. AI agent (ChatGPT Codex với computer use) soạn bản nháp mỗi ngày qua trang quản '
        + 'trị; chủ trang duyệt hoặc để lại nhận xét cho AI chỉnh sửa.',
    },
    diagram: [
      {
        nodes: [
          {name: {en: 'Reader browser', vi: 'Trình duyệt người đọc'}},
          {name: 'AI agent', detail: 'Codex, computer use'},
          {name: 'ipinfo.io', detail: {en: 'read enrichment', vi: 'bổ sung dữ liệu lượt đọc'}},
        ],
      },
      {via: 'HTML (SSR)', nodes: [{name: 'Express SSR', detail: 'Angular 21'}]},
      {via: 'protobuf', nodes: [{name: 'kira-news-247-service', detail: 'Spring Boot'}]},
      {nodes: [{name: 'Oracle Autonomous Database', detail: 'Flyway'}]},
    ],
    stack: ['Java 25', 'Spring Boot 3.5', 'Spring Security', 'JPA', 'Flyway', 'Oracle Autonomous Database',
      'Protocol Buffers', 'Angular 21 SSR', 'Signals', 'httpResource', 'RxJS', 'Tailwind CSS v4', 'spartan-ng'],
    features: [
      {
        en: 'Review workflow DRAFT → IN_REVIEW → (CHANGES_REQUESTED) → PUBLISHED → ARCHIVED, plus REJECTED',
        vi: 'Quy trình duyệt DRAFT → IN_REVIEW → (CHANGES_REQUESTED) → PUBLISHED → ARCHIVED, cùng REJECTED',
      },
      {
        en: 'The AI editor role can only submit; it can never publish or read analytics',
        vi: 'Vai trò biên tập AI chỉ được gửi bài; không thể đăng bài hay xem thống kê',
      },
      {
        en: 'Owner comments must be resolved before a resubmit; every save keeps a revision',
        vi: 'Phải xử lý hết nhận xét trước khi gửi lại; mỗi lần lưu đều giữ một phiên bản',
      },
      {
        en: 'Protobuf-only API shared by service and UI from one .proto contract',
        vi: 'API thuần Protobuf, service và UI dùng chung một định nghĩa .proto',
      },
      {
        en: 'Server-rendered public pages with title, canonical and JSON-LD, plus sitemap.xml, rss.xml and robots.txt',
        vi: 'Trang công khai render phía server với title, canonical và JSON-LD, cùng sitemap.xml, rss.xml và robots.txt',
      },
      {
        en: 'Read tracking enriched by ipinfo.io in the reader’s browser, never blocking reading',
        vi: 'Theo dõi lượt đọc, bổ sung dữ liệu từ ipinfo.io ngay trên trình duyệt, không cản trở việc đọc',
      },
      {
        en: 'Admin dashboard and reads report; 5 failed logins lock for 15 minutes',
        vi: 'Trang tổng quan quản trị và báo cáo lượt đọc; đăng nhập sai 5 lần sẽ khóa 15 phút',
      },
    ],
  },
  {
    id: 'kira-memory',
    name: 'Kira Memory',
    tagline: {
      en: 'Private photo and video memories for two',
      vi: 'Lưu giữ ảnh và video kỷ niệm riêng cho hai người',
    },
    description: {
      en: 'A private site for two fixed accounts to keep photos, videos and messages. Media is stored on Hugging Face '
        + 'or Cloudflare R2 and served through signed, Cloudflare-cacheable URLs.',
      vi: 'Trang riêng tư cho hai tài khoản cố định để lưu ảnh, video và tin nhắn. Media được lưu trên Hugging Face hoặc '
        + 'Cloudflare R2 và phân phối qua URL có chữ ký, cache được trên Cloudflare.',
    },
    diagram: [
      {nodes: [{name: 'kira-memory-ui', detail: 'Angular 22 · zoneless'}]},
      {
        via: {en: '/api · /m (same origin)', vi: '/api · /m (cùng origin)'},
        nodes: [{name: 'Cloudflare cache', detail: {en: 'caches /m/* media', vi: 'cache media /m/*'}}],
      },
      {nodes: [{name: 'kira-memory-service', detail: 'Spring Boot · SSE'}]},
      {
        nodes: [
          {name: 'MySQL 8', detail: 'Flyway · JdbcClient'},
          {name: 'Hugging Face', detail: {en: 'private dataset', vi: 'dataset riêng tư'}},
          {name: 'Cloudflare R2', detail: 'S3 API'},
        ],
      },
    ],
    stack: ['Java 25', 'Spring Boot 3.5', 'MySQL 8', 'Flyway', 'JdbcClient', 'JWT', 'Server-Sent Events',
      'Hugging Face', 'Cloudflare R2', 'Angular 22', 'Angular CDK', 'Testcontainers'],
    features: [
      {
        en: 'Two fixed accounts (admin and viewer), no registration',
        vi: 'Hai tài khoản cố định (quản trị và người xem), không có đăng ký',
      },
      {en: 'Albums with pinning, captions and bulk move', vi: 'Album có ghim, chú thích và di chuyển hàng loạt'},
      {
        en: 'Uploads up to 2 GB in 32 MB chunks; re-sending a chunk is safe',
        vi: 'Tải lên tối đa 2 GB theo từng phần 32 MB; gửi lại một phần vẫn an toàn',
      },
      {
        en: 'Storage provider (Hugging Face or R2) switchable per new upload',
        vi: 'Chọn được nơi lưu trữ (Hugging Face hoặc R2) cho mỗi lần tải lên mới',
      },
      {
        en: 'Cookie-free, immutable, HMAC-signed media URLs with Range streaming',
        vi: 'URL media không cần cookie, bất biến, ký bằng HMAC, hỗ trợ phát theo Range',
      },
      {en: 'Realtime message box over SSE', vi: 'Hộp tin nhắn thời gian thực qua SSE'},
      {
        en: 'Message widget shapes (heart, star, flower…), the same on every device',
        vi: 'Khung tin nhắn nhiều hình dạng (trái tim, ngôi sao, bông hoa…), giống nhau trên mọi thiết bị',
      },
    ],
  },
  {
    id: 'kira-affilate',
    name: 'Kira Affiliate',
    tagline: {
      en: 'Shopee Affiliate platform for Vietnamese users',
      vi: 'Nền tảng Shopee Affiliate cho người dùng Việt Nam',
    },
    description: {
      en: 'A platform for Shopee affiliates: link conversion, order and commission tracking, reports, product and '
        + 'campaign lookup, guides, and tax/legal reference content.',
      vi: 'Nền tảng cho người làm Shopee Affiliate: chuyển đổi link, theo dõi đơn hàng và hoa hồng, báo cáo, tra cứu sản '
        + 'phẩm và chiến dịch, hướng dẫn, và nội dung tham khảo về thuế và pháp lý.',
    },
    diagram: [
      {nodes: [{name: 'kira-affilate-ui', detail: 'Angular 22 · Chart.js'}]},
      {via: '/api', nodes: [{name: 'kira-affilate-service', detail: 'Spring Boot'}]},
      {
        nodes: [
          {name: 'MySQL 8', detail: {en: 'Flyway · per-user rows', vi: 'Flyway · dữ liệu theo người dùng'}},
          {
            name: 'Shopee Affiliate Open API',
            detail: {en: 'per-user AppID/Secret', vi: 'AppID/Secret theo người dùng'},
          },
        ],
      },
    ],
    stack: ['Java 25', 'Spring Boot 3.5', 'MySQL 8', 'Flyway', 'Angular 22', 'Tailwind CSS v4', 'Chart.js',
      'Testcontainers', 'Playwright'],
    features: [
      {en: 'Affiliate link conversion', vi: 'Chuyển đổi link affiliate'},
      {
        en: 'Order and commission sync with idempotent upserts',
        vi: 'Đồng bộ đơn hàng và hoa hồng bằng upsert idempotent',
      },
      {en: 'Reports and statistics with charts', vi: 'Báo cáo và thống kê bằng biểu đồ'},
      {en: 'Product and campaign lookup', vi: 'Tra cứu sản phẩm và chiến dịch'},
      {
        en: 'Each user enters their own Shopee credentials; the secret is AES-256-GCM encrypted and never returned',
        vi: 'Mỗi người dùng nhập thông tin Shopee của mình; secret được mã hóa AES-256-GCM và không bao giờ trả về',
      },
      {
        en: 'Every query is scoped to the signed-in user',
        vi: 'Mọi truy vấn đều giới hạn trong phạm vi người dùng đang đăng nhập',
      },
      {
        en: 'Honest about Shopee limits: no click counts or "paid" status are invented',
        vi: 'Minh bạch về giới hạn của Shopee: không tự tạo số lượt nhấp hay trạng thái "đã thanh toán"',
      },
      {
        en: 'Tax and legal reference content that cites its source and marks what is verified',
        vi: 'Nội dung tham khảo về thuế và pháp lý có dẫn nguồn và đánh dấu phần đã kiểm chứng',
      },
    ],
  },
  {
    id: 'know-stack',
    name: 'KnowStack',
    tagline: {
      en: 'Developer knowledge library and interview-prep vault',
      vi: 'Thư viện kiến thức lập trình và ôn phỏng vấn',
    },
    description: {
      en: 'A knowledge library for developers and interview preparation, running as one Cloudflare Worker: a Hono API '
        + 'and a React SPA served as static assets, with Cloudflare D1 as the database.',
      vi: 'Thư viện kiến thức cho lập trình viên và ôn luyện phỏng vấn, chạy trên một Cloudflare Worker duy nhất: API Hono '
        + 'và React SPA phục vụ dạng tệp tĩnh, dùng Cloudflare D1 làm cơ sở dữ liệu.',
    },
    diagram: [
      {
        nodes: [
          {name: 'React SPA', detail: {en: 'library · articles · admin', vi: 'thư viện · bài viết · quản trị'}},
          {name: {en: 'External agent', vi: 'Agent bên ngoài'}, detail: 'bearer token'},
        ],
      },
      {
        via: '/api/*',
        nodes: [{name: 'Cloudflare Worker', detail: {en: 'Hono API + static assets', vi: 'API Hono + tệp tĩnh'}}],
      },
      {
        nodes: [
          {name: 'Cloudflare D1', detail: 'Drizzle ORM'},
          {name: 'Workers AI', detail: {en: 'article drafts', vi: 'soạn nháp bài viết'}},
          {
            name: 'ip-api.com',
            detail: {en: 'visitor geo, cached per IP', vi: 'vị trí khách truy cập, cache theo IP'},
          },
        ],
      },
    ],
    stack: ['React', 'React Router', 'TypeScript', 'Vite', 'Hono', 'Cloudflare Workers', 'Cloudflare D1',
      'Drizzle ORM', 'Workers AI', 'Mermaid', 'DOMPurify', 'Vitest'],
    features: [
      {
        en: 'Knowledge library with search, tags, category, seniority filter and bookmarks',
        vi: 'Thư viện kiến thức có tìm kiếm, thẻ, danh mục, lọc theo cấp độ và đánh dấu',
      },
      {
        en: 'Article pages with table of contents, callouts, Mermaid diagrams, listen and export',
        vi: 'Trang bài viết có mục lục, khung ghi chú, sơ đồ Mermaid, nghe đọc và xuất file',
      },
      {
        en: 'Ask a question with similar-topic search and local drafts',
        vi: 'Đặt câu hỏi kèm tìm chủ đề tương tự và lưu nháp trên máy',
      },
      {
        en: 'Admin question queue that turns questions into draft articles',
        vi: 'Hàng đợi câu hỏi cho quản trị viên, chuyển câu hỏi thành bài nháp',
      },
      {
        en: 'AI article editor: Workers AI drafts, split preview, publish',
        vi: 'Trình soạn bài với AI: Workers AI soạn nháp, xem trước song song, đăng bài',
      },
      {
        en: 'Analytics for traffic, engagement and visitor geography',
        vi: 'Thống kê lượt truy cập, mức độ tương tác và vị trí khách truy cập',
      },
      {
        en: 'Agent studio: goals for an external agent whose API can only create drafts, never publish',
        vi: 'Agent studio: giao mục tiêu cho agent bên ngoài, API của agent chỉ tạo được bản nháp, không thể đăng bài',
      },
    ],
  },
  {
    id: 'kira-tool',
    name: 'Kira Tool',
    tagline: {en: 'Google Drive / Scribd to PDF export', vi: 'Xuất tài liệu Google Drive / Scribd sang PDF'},
    description: {
      en: 'A public, no-login tool that renders Google Drive and Scribd documents to PDF.',
      vi: 'Công cụ công khai, không cần đăng nhập, chuyển tài liệu Google Drive và Scribd sang PDF.',
    },
    diagram: [
      {nodes: [{name: 'kira-tool-ui', detail: 'Angular 22 · Signals'}]},
      {
        via: {en: 'same origin', vi: 'cùng origin'},
        nodes: [{name: 'nginx', detail: {en: '/tool-service/ proxy', vi: 'proxy /tool-service/'}}],
      },
      {
        nodes: [
          {
            name: 'kira-tool-service',
            detail: {en: 'Express 5 · job API + bounded worker pool', vi: 'Express 5 · API tác vụ + nhóm worker giới hạn'},
          },
        ],
      },
      {
        nodes: [
          {name: 'patchright', detail: {en: 'one browser per job', vi: 'mỗi tác vụ một trình duyệt'}},
          {name: 'node:sqlite', detail: {en: 'tool_job table', vi: 'bảng tool_job'}},
          {
            name: {en: 'PDF storage', vi: 'Lưu trữ PDF'},
            detail: {en: 'files by job id', vi: 'tệp theo mã tác vụ'},
          },
        ],
      },
    ],
    stack: ['Node.js 22 (TypeScript)', 'Express 5', 'patchright (Playwright fork)', 'node:sqlite', 'Angular 22',
      'Signals', 'nginx'],
    features: [
      {
        en: 'Link allowlist (https Google Drive and Scribd only); the browser only opens a URL rebuilt from the '
          + 'document ID',
        vi: 'Chỉ chấp nhận link https của Google Drive và Scribd; trình duyệt chỉ mở URL được dựng lại từ mã tài liệu',
      },
      {
        en: 'Bounded worker pool with a queue of 20; a full queue answers 429 QUEUE_FULL',
        vi: 'Nhóm worker giới hạn với hàng đợi 20; hàng đợi đầy trả về 429 QUEUE_FULL',
      },
      {
        en: 'Job lifecycle QUEUED → RUNNING → SUCCEEDED / FAILED / CANCELLED, retry up to 3 attempts, expiry after '
          + 'retention',
        vi: 'Vòng đời tác vụ QUEUED → RUNNING → SUCCEEDED / FAILED / CANCELLED, thử tối đa 3 lần, hết hạn sau thời gian '
          + 'lưu giữ',
      },
      {
        en: 'Jobs left RUNNING by a restart are re-queued automatically',
        vi: 'Tác vụ còn RUNNING sau khi khởi động lại được tự động đưa lại vào hàng đợi',
      },
      {
        en: 'Never solves captchas: a bot-challenge page fails the job fast with PROVIDER_BLOCKED',
        vi: 'Không bao giờ giải captcha: gặp trang kiểm tra bot thì tác vụ dừng ngay với PROVIDER_BLOCKED',
      },
      {
        en: 'Anonymous owner cookie scopes each browser to its own jobs; CSRF and per-IP rate limit (10/min)',
        vi: 'Cookie ẩn danh giới hạn mỗi trình duyệt trong tác vụ của mình; chống CSRF và giới hạn theo IP (10/phút)',
      },
      {
        en: 'RFC 9457 problem+json errors with stable codes',
        vi: 'Lỗi theo chuẩn RFC 9457 problem+json với mã lỗi ổn định',
      },
    ],
  },
];
