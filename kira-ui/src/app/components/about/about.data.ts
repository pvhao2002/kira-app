// Text of the portfolio page except the projects (projects.data.ts). Every sentence needs `en` and `vi`.

import {Text} from '../../services/language.service';
import {DiagramLayer} from './projects.data';

export interface TitledText {
  title: Text;
  text: Text;
}

export const EMAIL = 'hao.phamvan2308@gmail.com';
export const GITHUB_URL = 'https://github.com/pvhao2002';
export const LINKEDIN_URL = 'https://www.linkedin.com/in/haopv23/';

export const UI = {
  pageTitle: {
    en: 'Pham Van Hao (KIRA) | Java Spring Boot Angular Developer',
    vi: 'Pham Van Hao (KIRA) | Lập trình viên Java Spring Boot Angular',
  },
  pageDescription: {
    en: 'Pham Van Hao, also known as KIRA, is a Java Developer focused on backend engineering with Java and '
      + 'Spring Boot, also building full-stack web applications with Angular.',
    vi: 'Pham Van Hao (KIRA) là lập trình viên Java, tập trung vào backend với Java và Spring Boot, đồng thời '
      + 'xây dựng ứng dụng web full-stack với Angular.',
  },
  skipToContent: {en: 'Skip to content', vi: 'Đến nội dung chính'},
  mainNav: {en: 'Main', vi: 'Điều hướng chính'},
  language: {en: 'Language', vi: 'Ngôn ngữ'},

  openTo: {
    en: 'Open to Java Backend and Full-Stack roles · Ho Chi Minh City',
    vi: 'Sẵn sàng cho vị trí Java Backend và Full-Stack · TP. Hồ Chí Minh',
  },
  role: {
    en: 'Full-Stack Java Developer, Spring Boot and Angular',
    vi: 'Lập trình viên Full-Stack Java, Spring Boot và Angular',
  },
  intro: {
    en: 'I build and maintain a real-time trading, risk-control and accounting platform that traders, risk teams '
      + 'and accountants use every day.',
    vi: 'Tôi xây dựng và bảo trì nền tảng giao dịch thời gian thực, kiểm soát rủi ro và kế toán mà trader, đội '
      + 'rủi ro và kế toán viên sử dụng hằng ngày.',
  },
  emailMe: {en: 'Email me', vi: 'Gửi email'},

  experience: {en: 'Experience', vi: 'Kinh nghiệm'},
  projects: {en: 'Projects', vi: 'Dự án'},
  projectsIntro: {
    en: 'Side projects I design, build and self-host.',
    vi: 'Các dự án cá nhân do tôi thiết kế, xây dựng và tự vận hành.',
  },
  otherProjects: {en: 'More projects', vi: 'Các dự án khác'},
  details: {en: 'Architecture and features', vi: 'Kiến trúc và tính năng'},
  challenges: {en: 'Why it is hard', vi: 'Điểm khó'},
  architecture: {en: 'Architecture', vi: 'Kiến trúc'},
  features: {en: 'Main features', vi: 'Tính năng chính'},
  stack: {en: 'Tech stack', vi: 'Công nghệ'},
  migration: {en: 'Migration', vi: 'Chuyển đổi công nghệ'},
  before: {en: 'Before', vi: 'Trước'},
  after: {en: 'After', vi: 'Sau'},
  to: {en: 'to', vi: 'sang'},

  skills: {en: 'Skills', vi: 'Kỹ năng'},
  about: {en: 'About', vi: 'Giới thiệu'},
  education: {en: 'Education', vi: 'Học vấn'},
  contact: {en: 'Contact', vi: 'Liên hệ'},
  contactTitle: {en: 'Let’s connect', vi: 'Hãy kết nối'},
  contactText: {
    en: 'I am open to Java Backend and Full-Stack Developer opportunities. If my experience matches your team’s '
      + 'needs, I would be happy to discuss the role.',
    vi: 'Tôi sẵn sàng cho các cơ hội Java Backend và Full-Stack Developer. Nếu kinh nghiệm của tôi phù hợp với nhu '
      + 'cầu của đội ngũ, tôi rất vui được trao đổi thêm về vị trí này.',
  },
  builtWith: {en: 'Built with Angular.', vi: 'Xây dựng bằng Angular.'},
} satisfies Record<string, Text>;

export const EXPERIENCE = {
  role: {en: 'Java Developer (Spring Boot + Angular)', vi: 'Lập trình viên Java (Spring Boot + Angular)'},
  period: {en: '03/2024 – Present', vi: '03/2024 – Hiện tại'},
  project: {
    en: 'Real-time trading, risk-control and back-office accounting platform',
    vi: 'Nền tảng giao dịch thời gian thực, kiểm soát rủi ro và kế toán back-office',
  },
  summary: {
    en: 'I build and maintain the systems that traders, risk teams and accountants rely on every day: monitoring '
      + 'and risk reports, accounting modules, a trader portal and automation jobs. I collaborate with business '
      + 'and QA teams to deliver features through testing, staging and production.',
    vi: 'Tôi xây dựng và bảo trì các hệ thống mà trader, đội rủi ro và kế toán viên dựa vào hằng ngày: báo cáo giám '
      + 'sát và rủi ro, các phân hệ kế toán, cổng thông tin cho trader và các tác vụ tự động. Tôi phối hợp với đội '
      + 'nghiệp vụ và QA để đưa tính năng qua các môi trường testing, staging và production.',
  },
  highlights: [
    {
      title: {en: 'Production performance', vi: 'Hiệu năng production'},
      text: {
        en: 'Fixed production timeouts by optimizing heavy SQL, adding pre-aggregated tables and splitting '
          + 'scheduled jobs.',
        vi: 'Khắc phục lỗi timeout trên production bằng cách tối ưu các câu SQL nặng, thêm bảng tổng hợp sẵn và tách '
          + 'nhỏ các tác vụ định kỳ.',
      },
    },
    {
      title: {en: 'Accounting modules', vi: 'Phân hệ kế toán'},
      text: {
        en: 'Built Journal, Ledger, Fund Control and Chart of Accounts.',
        vi: 'Xây dựng Sổ nhật ký, Sổ cái, Kiểm soát quỹ và Hệ thống tài khoản.',
      },
    },
    {
      title: {en: 'Trader portal', vi: 'Cổng thông tin cho trader'},
      text: {
        en: 'Built the Angular app and Spring Boot services, including role-based user management and account '
          + 'configuration.',
        vi: 'Xây dựng ứng dụng Angular và các dịch vụ Spring Boot, gồm quản lý người dùng phân quyền theo vai trò và '
          + 'cấu hình tài khoản.',
      },
    },
    {
      title: {en: 'Risk monitoring and reporting', vi: 'Giám sát và báo cáo rủi ro'},
      text: {
        en: 'Delivered monitoring and risk report features, backed by scheduled jobs that collect data from '
          + 'external sources.',
        vi: 'Phát triển các tính năng giám sát và báo cáo rủi ro, dựa trên các tác vụ định kỳ thu thập dữ liệu từ '
          + 'nguồn bên ngoài.',
      },
    },
    {
      title: {en: 'Stability', vi: 'Độ ổn định'},
      text: {
        en: 'Investigated and fixed memory leaks in long-running services.',
        vi: 'Điều tra và khắc phục rò rỉ bộ nhớ trong các dịch vụ chạy dài ngày.',
      },
    },
    {
      title: {en: 'Large data handling', vi: 'Xử lý dữ liệu lớn'},
      text: {
        en: 'Added virtual scrolling for large lists and fixed failing Excel exports by reusing Apache POI cell '
          + 'styles.',
        vi: 'Thêm virtual scrolling cho danh sách lớn và sửa lỗi xuất Excel bằng cách tái sử dụng cell style của '
          + 'Apache POI.',
      },
    },
  ] satisfies TitledText[],
};

export const SKILL_GROUPS: {label: Text; summary: Text; skills: Text[]}[] = [
  {
    label: 'Backend',
    summary: {
      en: 'My core strength: designing and building reliable services with Java and Spring Boot.',
      vi: 'Thế mạnh chính của tôi: thiết kế và xây dựng các dịch vụ đáng tin cậy với Java và Spring Boot.',
    },
    skills: ['Java', 'Spring Boot', 'JPA / Hibernate', 'REST APIs', 'RabbitMQ'],
  },
  {
    label: 'Frontend',
    summary: {
      en: 'Responsive Angular interfaces that connect cleanly to the services behind them.',
      vi: 'Giao diện Angular thích ứng mọi màn hình, kết nối gọn gàng với các dịch vụ phía sau.',
    },
    skills: ['Angular', 'TypeScript', 'RxJS', 'Signals', 'Tailwind CSS'],
  },
  {
    label: {en: 'Database and data', vi: 'Database và dữ liệu'},
    summary: {
      en: 'End-to-end pipelines from raw sources to clean data exposed through APIs.',
      vi: 'Quy trình trọn vẹn từ nguồn dữ liệu thô đến dữ liệu sạch cung cấp qua API.',
    },
    skills: [
      'MySQL',
      {en: 'SQL optimization', vi: 'Tối ưu SQL'},
      {en: 'Web crawling', vi: 'Thu thập dữ liệu web'},
      {en: 'Data processing', vi: 'Xử lý dữ liệu'},
    ],
  },
  {
    label: {en: 'Deployment', vi: 'Triển khai'},
    summary: {
      en: 'Deploying and self-hosting applications on cloud infrastructure.',
      vi: 'Triển khai và tự vận hành ứng dụng trên hạ tầng đám mây.',
    },
    skills: ['Docker', 'NGINX', 'Cloudflare', 'Oracle Cloud', 'AWS'],
  },
];

export const ABOUT_PARAGRAPHS: Text[] = [
  {
    en: 'I am a Java developer based in Ho Chi Minh City and an Information Technology graduate of HCMUTE. Since '
      + 'March 2024, I have worked on a trading, risk monitoring, and back-office accounting platform, developing '
      + 'Spring Boot services and Angular interfaces.',
    vi: 'Tôi là lập trình viên Java tại TP. Hồ Chí Minh, tốt nghiệp ngành Công nghệ Thông tin tại HCMUTE. Từ tháng '
      + '3/2024, tôi tham gia phát triển nền tảng giao dịch, giám sát rủi ro và kế toán back-office, xây dựng các '
      + 'dịch vụ Spring Boot và giao diện Angular.',
  },
  {
    en: 'My strengths include API development, data modeling, SQL optimization, and troubleshooting production '
      + 'issues. I also build scheduled data collection and processing workflows, and have hands-on experience '
      + 'deploying web applications using NGINX, Cloudflare, Oracle Cloud, and AWS.',
    vi: 'Thế mạnh của tôi gồm phát triển API, mô hình hóa dữ liệu, tối ưu SQL và xử lý sự cố trên production. Tôi '
      + 'cũng xây dựng các quy trình thu thập và xử lý dữ liệu theo lịch, và có kinh nghiệm thực tế triển khai ứng '
      + 'dụng web với NGINX, Cloudflare, Oracle Cloud và AWS.',
  },
  {
    en: 'I am seeking a Java Backend or Full-Stack Developer role where I can contribute to reliable business '
      + 'applications and deepen my backend engineering expertise.',
    vi: 'Tôi đang tìm vị trí Java Backend hoặc Full-Stack Developer, nơi tôi có thể đóng góp vào các ứng dụng doanh '
      + 'nghiệp đáng tin cậy và nâng cao chuyên môn backend.',
  },
];

export const EDUCATION: {school: Text; degree: Text} = {
  school: {
    en: 'Ho Chi Minh City University of Technology and Education (HCMUTE)',
    vi: 'Trường Đại học Sư phạm Kỹ thuật TP. Hồ Chí Minh (HCMUTE)',
  },
  degree: {en: 'Bachelor of Information Technology', vi: 'Cử nhân Công nghệ Thông tin'},
};

// Names hosts by role/size only (no IPs) and no specific app on purpose.
export const HOSTING = {
  title: {en: 'How my apps are hosted', vi: 'Cách tôi vận hành ứng dụng'},
  summary: {
    en: 'I run my apps on six Linux servers behind Cloudflare. GitHub Actions tests and deploys them with Docker, '
      + 'and hosting stays within free tiers.',
    vi: 'Tôi chạy các ứng dụng trên sáu máy chủ Linux phía sau Cloudflare. GitHub Actions kiểm thử và triển khai bằng '
      + 'Docker, và chi phí hosting nằm trong các gói miễn phí.',
  },
  details: {en: 'Diagram, pipeline and trade-offs', vi: 'Sơ đồ, quy trình triển khai và đánh đổi'},
  diagramTitle: {en: 'From the domain to the databases', vi: 'Từ tên miền đến cơ sở dữ liệu'},
  diagram: [
    {
      nodes: [
        {
          name: 'kira.id.vn',
          detail: {en: 'One subdomain per app: *.kira.id.vn', vi: 'Mỗi ứng dụng một tên miền con: *.kira.id.vn'},
        },
      ],
    },
    {
      title: 'Cloudflare',
      via: {en: 'DNS lookup', vi: 'phân giải DNS'},
      nodes: [
        {name: 'DNS', detail: {en: 'Authoritative DNS, proxied records', vi: 'DNS chính, bản ghi qua proxy'}},
        {
          name: 'Edge',
          detail: {
            en: 'CDN cache · Universal SSL · DDoS mitigation',
            vi: 'Cache CDN · Universal SSL · chống DDoS',
          },
        },
      ],
    },
    {
      title: {en: 'VPS fleet, monitored with Beszel', vi: 'Cụm VPS, giám sát bằng Beszel'},
      via: 'HTTPS · Full (strict)',
      nodes: [
        {name: 'VPS 1', detail: '8 GB RAM'},
        {name: 'VPS 2', detail: '24 GB RAM'},
        {name: 'VPS 3', detail: '20 GB RAM'},
        {name: 'VPS 4', detail: '4 GB RAM'},
        {name: 'VPS 5', detail: '1 GB RAM'},
        {name: 'VPS 6', detail: '1 GB RAM'},
      ],
    },
    {
      title: {
        en: 'On each host: Ubuntu, firewall open on 22, 80, 443',
        vi: 'Trên mỗi máy: Ubuntu, tường lửa mở cổng 22, 80, 443',
      },
      nodes: [
        {
          name: 'nginx (host)',
          detail: {
            en: 'TLS, HTTP → HTTPS, HSTS; routes each subdomain',
            vi: 'TLS, HTTP → HTTPS, HSTS; định tuyến từng tên miền con',
          },
        },
      ],
    },
    {
      via: {en: '127.0.0.1 only', vi: 'chỉ 127.0.0.1'},
      nodes: [
        {
          name: 'Angular',
          detail: {en: 'nginx web container serving the build', vi: 'container nginx phục vụ bản build'},
        },
      ],
    },
    {
      via: {en: '/api · same origin', vi: '/api · cùng origin'},
      nodes: [
        {
          name: {en: 'Java and other services', vi: 'Java và các dịch vụ khác'},
          detail: 'Spring Boot (Java 25) · Node.js · log stack',
        },
      ],
    },
    {
      via: {en: 'Docker network', vi: 'mạng Docker'},
      nodes: [
        {
          name: {en: 'Databases', vi: 'Cơ sở dữ liệu'},
          detail: {
            en: 'PostgreSQL 17 · MySQL 8 on named volumes',
            vi: 'PostgreSQL 17 · MySQL 8 trên named volume',
          },
        },
      ],
    },
  ] satisfies DiagramLayer[],
  lists: [
    {
      title: {en: 'Security and operations', vi: 'Bảo mật và vận hành'},
      items: [
        {
          en: 'TLS mode Full (strict) with a wildcard Cloudflare Origin Certificate for *.kira.id.vn',
          vi: 'TLS chế độ Full (strict) với chứng chỉ Cloudflare Origin wildcard cho *.kira.id.vn',
        },
        {
          en: 'nginx trusts CF-Connecting-IP only from Cloudflare’s published IP ranges',
          vi: 'nginx chỉ tin CF-Connecting-IP từ các dải IP do Cloudflare công bố',
        },
        {
          en: 'Every container port is bound to 127.0.0.1; databases are never published publicly',
          vi: 'Mọi cổng container chỉ mở trên 127.0.0.1; cơ sở dữ liệu không bao giờ công khai ra ngoài',
        },
        {
          en: 'Docker health checks and restart policies; Beszel for host metrics, Grafana + Loki + Alloy for logs',
          vi: 'Health check và tự khởi động lại của Docker; Beszel cho chỉ số máy chủ, Grafana + Loki + Alloy cho log',
        },
        {
          en: 'Object storage on Cloudflare R2 (S3 API) and Hugging Face private datasets',
          vi: 'Lưu trữ tệp trên Cloudflare R2 (S3 API) và dataset riêng tư của Hugging Face',
        },
      ],
    },
    {
      title: {en: 'How it stays fast', vi: 'Vì sao chạy nhanh'},
      items: [
        {
          en: 'Cloudflare’s edge serves cached static bundles and immutable media, so the VPS mostly answers API '
            + 'calls.',
          vi: 'Cloudflare phục vụ bundle tĩnh và media đã cache, nên VPS chủ yếu chỉ trả lời các lệnh gọi API.',
        },
        {
          en: 'Hashed bundles are cached for a year; index.html is never cached.',
          vi: 'Bundle có hash được cache một năm; index.html không bao giờ cache.',
        },
        {
          en: 'Apps are spread across several hosts, so a heavy job on one does not slow the others.',
          vi: 'Ứng dụng được chia ra nhiều máy, nên một tác vụ nặng không làm chậm các ứng dụng khác.',
        },
        {
          en: 'Spring Boot runs on Java virtual threads, with capped JVM memory.',
          vi: 'Spring Boot chạy trên virtual thread của Java, với bộ nhớ JVM có giới hạn.',
        },
        {
          en: 'Same-origin /api proxying: no CORS preflights, and SameSite=Strict cookies work.',
          vi: 'Proxy /api cùng origin: không cần CORS preflight và dùng được cookie SameSite=Strict.',
        },
      ],
    },
    {
      title: {en: 'What the free tiers cover', vi: 'Các gói miễn phí bao gồm'},
      items: [
        {
          en: 'Oracle Cloud Always Free: Ampere A1 compute up to 4 OCPUs and 24 GB of memory, up to 200 GB of block '
            + 'storage and 10 TB of outbound data per month',
          vi: 'Oracle Cloud Always Free: máy Ampere A1 tối đa 4 OCPU và 24 GB bộ nhớ, tối đa 200 GB block storage và '
            + '10 TB dữ liệu gửi ra mỗi tháng',
        },
        {
          en: 'Cloudflare Free plan: authoritative DNS, CDN caching, Universal SSL, free Origin CA certificates '
            + '(valid up to 15 years) and unmetered DDoS mitigation',
          vi: 'Cloudflare Free: DNS chính, cache CDN, Universal SSL, chứng chỉ Origin CA miễn phí (hiệu lực tối đa 15 '
            + 'năm) và chống DDoS không giới hạn',
        },
        {
          en: 'Cloudflare R2: a free storage tier and no egress fees',
          vi: 'Cloudflare R2: gói lưu trữ miễn phí và không tính phí băng thông ra',
        },
        {
          en: 'Hugging Face: private datasets hold large media for free',
          vi: 'Hugging Face: dataset riêng tư lưu media dung lượng lớn miễn phí',
        },
      ],
    },
  ] satisfies {title: Text; items: Text[]}[],
  pipelineTitle: {en: 'Deploy pipeline (GitHub Actions)', vi: 'Quy trình triển khai (GitHub Actions)'},
  pipeline: [
    'push to master',
    {en: 'tests', vi: 'kiểm thử'},
    {en: 'package', vi: 'đóng gói'},
    'SSH',
    'docker compose up -d --build',
    {en: 'health-check loop', vi: 'vòng lặp health check'},
  ] satisfies Text[],
  tradeOffTitle: {en: 'The trade-off', vi: 'Đánh đổi'},
  tradeOff: {
    en: 'Each app runs on a single host, so it goes down with that host. Docker health checks, restart policies, '
      + 'Beszel monitoring and a backup of the previous release on every deploy (for rollback) mitigate it.',
    vi: 'Mỗi ứng dụng chỉ chạy trên một máy, nên sẽ ngừng khi máy đó gặp sự cố. Health check và tự khởi động lại của '
      + 'Docker, giám sát bằng Beszel và bản sao lưu phiên bản trước ở mỗi lần triển khai (để rollback) giúp giảm '
      + 'rủi ro này.',
  },
};
