import type { JavaProblem } from '../types';

/**
 * Every `code` is a complete, runnable Java 21 file whose public class is `Main`;
 * running it prints exactly the `output` of each sample, one per line, in order.
 */
export const javaProblems: JavaProblem[] = [
  {
    id: 'two-sum',
    category: 'java',
    level: 'de',
    title: 'Two Sum — tìm hai số có tổng bằng target',
    summary: 'Bài phỏng vấn kinh điển: từ O(n²) xuống O(n) nhờ HashMap.',
    tags: ['hashmap', 'mảng', 'phỏng-vấn'],
    problem:
      'Cho mảng số nguyên nums và số target. Trả về chỉ số của hai phần tử khác nhau có tổng bằng target. Đề bảo đảm có đúng một đáp án.',
    samples: [
      { input: 'nums = [2, 7, 11, 15], target = 9', output: '[0, 1]' },
      { input: 'nums = [3, 2, 4], target = 6', output: '[1, 2]' },
    ],
    hint: 'Với mỗi số x, bạn cần biết "target - x" đã xuất hiện trước đó chưa, và ở vị trí nào.',
    approach:
      'Duyệt mảng một lần, lưu Map<giá trị, chỉ số> những số đã gặp. Tại phần tử i, nếu map chứa target - nums[i] thì trả về ngay; nếu không, thêm nums[i] vào map. Kiểm tra trước khi thêm để không ghép một phần tử với chính nó.',
    code: `import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;

public class Main {
    static int[] twoSum(int[] nums, int target) {
        Map<Integer, Integer> seen = new HashMap<>();
        for (int i = 0; i < nums.length; i++) {
            Integer j = seen.get(target - nums[i]);
            if (j != null) {
                return new int[] {j, i};
            }
            seen.put(nums[i], i);
        }
        throw new IllegalArgumentException("Không có đáp án");
    }

    public static void main(String[] args) {
        System.out.println(Arrays.toString(twoSum(new int[] {2, 7, 11, 15}, 9)));
        System.out.println(Arrays.toString(twoSum(new int[] {3, 2, 4}, 6)));
    }
}
`,
    complexity: 'Thời gian O(n), bộ nhớ O(n).',
  },
  {
    id: 'valid-parentheses',
    category: 'java',
    level: 'de',
    title: 'Kiểm tra dấu ngoặc hợp lệ',
    summary: 'Dùng stack để kiểm tra chuỗi (), [], {} có đóng mở đúng thứ tự.',
    tags: ['stack', 'chuỗi', 'phỏng-vấn'],
    problem:
      'Cho chuỗi s chỉ gồm các ký tự ( ) [ ] { }. Chuỗi hợp lệ nếu mỗi ngoặc mở được đóng bởi đúng loại ngoặc, theo đúng thứ tự. In true/false.',
    samples: [
      { input: 's = "()[]{}"', output: 'true' },
      { input: 's = "([)]"', output: 'false' },
      { input: 's = "{[]}"', output: 'true' },
    ],
    hint: 'Ngoặc mở gần nhất phải được đóng trước tiên — đó chính là LIFO.',
    approach:
      'Gặp ngoặc mở thì đẩy ngoặc đóng tương ứng vào stack. Gặp ngoặc đóng thì stack phải không rỗng và phần tử pop ra phải trùng nó. Kết thúc, stack phải rỗng. Dùng ArrayDeque thay cho lớp Stack cũ (đồng bộ hoá, chậm hơn).',
    code: `import java.util.ArrayDeque;
import java.util.Deque;

public class Main {
    static boolean isValid(String s) {
        Deque<Character> expected = new ArrayDeque<>();
        for (char c : s.toCharArray()) {
            switch (c) {
                case '(' -> expected.push(')');
                case '[' -> expected.push(']');
                case '{' -> expected.push('}');
                default -> {
                    if (expected.isEmpty() || expected.pop() != c) {
                        return false;
                    }
                }
            }
        }
        return expected.isEmpty();
    }

    public static void main(String[] args) {
        System.out.println(isValid("()[]{}"));
        System.out.println(isValid("([)]"));
        System.out.println(isValid("{[]}"));
    }
}
`,
    complexity: 'Thời gian O(n), bộ nhớ O(n).',
  },
  {
    id: 'palindrome',
    category: 'java',
    level: 'de',
    title: 'Chuỗi đối xứng (palindrome)',
    summary: 'Hai con trỏ chạy từ hai đầu, bỏ qua ký tự không phải chữ/số.',
    tags: ['chuỗi', 'hai-con-trỏ'],
    problem:
      'Cho chuỗi s. Chỉ xét chữ cái và chữ số, không phân biệt hoa thường, kiểm tra s có đọc xuôi ngược như nhau không.',
    samples: [
      { input: 's = "A man, a plan, a canal: Panama"', output: 'true' },
      { input: 's = "race a car"', output: 'false' },
    ],
    hint: 'Không cần tạo chuỗi mới — so sánh trực tiếp từ hai đầu.',
    approach:
      'Đặt i ở đầu, j ở cuối. Bỏ qua ký tự không phải chữ/số bằng Character.isLetterOrDigit, so sánh Character.toLowerCase của hai bên rồi tiến dần vào giữa. Không cấp phát thêm bộ nhớ.',
    code: `public class Main {
    static boolean isPalindrome(String s) {
        int i = 0;
        int j = s.length() - 1;
        while (i < j) {
            char a = s.charAt(i);
            char b = s.charAt(j);
            if (!Character.isLetterOrDigit(a)) {
                i++;
            } else if (!Character.isLetterOrDigit(b)) {
                j--;
            } else if (Character.toLowerCase(a) != Character.toLowerCase(b)) {
                return false;
            } else {
                i++;
                j--;
            }
        }
        return true;
    }

    public static void main(String[] args) {
        System.out.println(isPalindrome("A man, a plan, a canal: Panama"));
        System.out.println(isPalindrome("race a car"));
    }
}
`,
    complexity: 'Thời gian O(n), bộ nhớ O(1).',
  },
  {
    id: 'char-frequency-streams',
    category: 'java',
    level: 'de',
    title: 'Đếm tần suất ký tự với Stream API',
    summary: 'groupingBy + counting: đếm số lần xuất hiện, giữ thứ tự gặp đầu tiên.',
    tags: ['stream', 'collections'],
    problem: 'Cho chuỗi s (chữ thường, không dấu cách). In ra số lần xuất hiện của từng ký tự theo thứ tự xuất hiện đầu tiên.',
    samples: [{ input: 's = "banana"', output: '{b=1, a=3, n=2}' }],
    hint: 'HashMap không giữ thứ tự — hãy truyền LinkedHashMap::new vào groupingBy.',
    approach:
      's.chars() cho IntStream, mapToObj chuyển về Character, rồi Collectors.groupingBy(Function.identity(), LinkedHashMap::new, Collectors.counting()) để vừa đếm vừa giữ thứ tự chèn.',
    code: `import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

public class Main {
    static Map<Character, Long> frequency(String s) {
        return s.chars()
                .mapToObj(c -> (char) c)
                .collect(Collectors.groupingBy(
                        Function.identity(), LinkedHashMap::new, Collectors.counting()));
    }

    public static void main(String[] args) {
        System.out.println(frequency("banana"));
    }
}
`,
    complexity: 'Thời gian O(n), bộ nhớ O(k) với k là số ký tự khác nhau.',
  },
  {
    id: 'binary-search',
    category: 'java',
    level: 'vua',
    title: 'Tìm kiếm nhị phân không lỗi tràn số',
    summary: 'Viết binary search đúng từng dấu bằng, và vì sao không dùng (lo + hi) / 2.',
    tags: ['tìm-kiếm', 'mảng', 'phỏng-vấn'],
    problem:
      'Cho mảng tăng dần nums và giá trị target. Trả về chỉ số của target, hoặc -1 nếu không có. Yêu cầu O(log n).',
    samples: [
      { input: 'nums = [-1, 0, 3, 5, 9, 12], target = 9', output: '4' },
      { input: 'nums = [-1, 0, 3, 5, 9, 12], target = 2', output: '-1' },
    ],
    hint: 'Giữ bất biến: nếu target có trong mảng thì nó nằm trong [lo, hi].',
    approach:
      'Vòng lặp while (lo <= hi), mid = lo + (hi - lo) / 2 (hoặc (lo + hi) >>> 1) để tránh tràn int khi mảng rất lớn — đúng lỗi từng tồn tại nhiều năm trong JDK. So sánh rồi thu hẹp một nửa.',
    code: `public class Main {
    static int search(int[] nums, int target) {
        int lo = 0;
        int hi = nums.length - 1;
        while (lo <= hi) {
            int mid = lo + (hi - lo) / 2;
            if (nums[mid] == target) {
                return mid;
            } else if (nums[mid] < target) {
                lo = mid + 1;
            } else {
                hi = mid - 1;
            }
        }
        return -1;
    }

    public static void main(String[] args) {
        int[] nums = {-1, 0, 3, 5, 9, 12};
        System.out.println(search(nums, 9));
        System.out.println(search(nums, 2));
    }
}
`,
    complexity: 'Thời gian O(log n), bộ nhớ O(1).',
  },
  {
    id: 'max-subarray-kadane',
    category: 'java',
    level: 'vua',
    title: 'Dãy con liên tiếp có tổng lớn nhất (Kadane)',
    summary: 'Quy hoạch động gọn trong một vòng lặp.',
    tags: ['quy-hoạch-động', 'mảng', 'phỏng-vấn'],
    problem: 'Cho mảng số nguyên nums (có thể âm). Tìm tổng lớn nhất của một dãy con liên tiếp khác rỗng.',
    samples: [
      { input: 'nums = [-2, 1, -3, 4, -1, 2, 1, -5, 4]', output: '6' },
      { input: 'nums = [-3, -1, -2]', output: '-1' },
    ],
    hint: 'Tại mỗi vị trí: nối tiếp dãy trước đó, hay bắt đầu lại từ chính phần tử này?',
    approach:
      'current = max(nums[i], current + nums[i]) là tổng lớn nhất của dãy kết thúc tại i; best là max của mọi current. Khởi tạo bằng nums[0] (không phải 0) để mảng toàn số âm vẫn đúng.',
    code: `public class Main {
    static int maxSubArray(int[] nums) {
        int current = nums[0];
        int best = nums[0];
        for (int i = 1; i < nums.length; i++) {
            current = Math.max(nums[i], current + nums[i]);
            best = Math.max(best, current);
        }
        return best;
    }

    public static void main(String[] args) {
        System.out.println(maxSubArray(new int[] {-2, 1, -3, 4, -1, 2, 1, -5, 4}));
        System.out.println(maxSubArray(new int[] {-3, -1, -2}));
    }
}
`,
    complexity: 'Thời gian O(n), bộ nhớ O(1).',
  },
  {
    id: 'reverse-linked-list',
    category: 'java',
    level: 'vua',
    title: 'Đảo ngược danh sách liên kết',
    summary: 'Ba con trỏ prev / current / next — bài nền tảng về con trỏ.',
    tags: ['linked-list', 'phỏng-vấn'],
    problem: 'Cho head của danh sách liên kết đơn. Đảo ngược danh sách và trả về head mới.',
    samples: [
      { input: '1 -> 2 -> 3 -> 4 -> 5', output: '5 -> 4 -> 3 -> 2 -> 1' },
      { input: '1 -> 2', output: '2 -> 1' },
    ],
    hint: 'Trước khi đổi current.next, phải lưu lại nút kế tiếp kẻo mất phần còn lại của danh sách.',
    approach:
      'Duyệt từ đầu: lưu next = current.next, đổi current.next = prev, rồi dời prev = current, current = next. Khi current null thì prev là head mới. Node là class thường chứ không phải record, vì record bất biến nên không gán lại next được.',
    code: `import java.util.StringJoiner;

public class Main {
    static final class Node {
        final int value;
        Node next;

        Node(int value, Node next) {
            this.value = value;
            this.next = next;
        }
    }

    static Node reverse(Node head) {
        Node prev = null;
        Node current = head;
        while (current != null) {
            Node next = current.next;
            current.next = prev;
            prev = current;
            current = next;
        }
        return prev;
    }

    static Node of(int... values) {
        Node head = null;
        for (int i = values.length - 1; i >= 0; i--) {
            head = new Node(values[i], head);
        }
        return head;
    }

    static String show(Node head) {
        StringJoiner joiner = new StringJoiner(" -> ");
        for (Node n = head; n != null; n = n.next) {
            joiner.add(String.valueOf(n.value));
        }
        return joiner.toString();
    }

    public static void main(String[] args) {
        System.out.println(show(reverse(of(1, 2, 3, 4, 5))));
        System.out.println(show(reverse(of(1, 2))));
    }
}
`,
    complexity: 'Thời gian O(n), bộ nhớ O(1).',
  },
  {
    id: 'lru-cache',
    category: 'java',
    level: 'kho',
    title: 'LRU Cache với LinkedHashMap',
    summary: 'Cache bỏ phần tử ít được dùng gần đây nhất — chỉ vài dòng nhờ accessOrder.',
    tags: ['collections', 'thiết-kế', 'phỏng-vấn'],
    problem:
      'Thiết kế cache dung lượng capacity với get(key) và put(key, value) đều O(1). Khi đầy, xoá phần tử ít được truy cập gần đây nhất. get trả -1 nếu không có.',
    samples: [
      {
        input: 'capacity = 2; put(1,1); put(2,2); get(1); put(3,3); get(2); get(3)',
        output: '1\n-1\n3',
      },
    ],
    hint: 'LinkedHashMap có chế độ accessOrder = true và hook removeEldestEntry.',
    approach:
      'Kế thừa LinkedHashMap với accessOrder = true để mỗi lần get/put đưa phần tử về cuối; override removeEldestEntry trả về size() > capacity để tự xoá phần tử đầu (cũ nhất). Trong phỏng vấn, có thể được yêu cầu tự viết bằng HashMap + danh sách liên kết đôi — ý tưởng giống hệt.',
    code: `import java.util.LinkedHashMap;
import java.util.Map;

public class Main {
    static final class LruCache<K, V> extends LinkedHashMap<K, V> {
        private final int capacity;

        LruCache(int capacity) {
            super(16, 0.75f, true);
            this.capacity = capacity;
        }

        @Override
        protected boolean removeEldestEntry(Map.Entry<K, V> eldest) {
            return size() > capacity;
        }
    }

    public static void main(String[] args) {
        LruCache<Integer, Integer> cache = new LruCache<>(2);
        cache.put(1, 1);
        cache.put(2, 2);
        System.out.println(cache.getOrDefault(1, -1));
        cache.put(3, 3);
        System.out.println(cache.getOrDefault(2, -1));
        System.out.println(cache.getOrDefault(3, -1));
    }
}
`,
    complexity: 'get/put O(1) trung bình, bộ nhớ O(capacity).',
  },
  {
    id: 'valid-anagram',
    category: 'java',
    level: 'de',
    title: 'Kiểm tra hai chuỗi là anagram',
    summary: 'Đếm tần suất ký tự bằng mảng 26 phần tử thay vì sắp xếp.',
    tags: ['chuỗi', 'mảng', 'phỏng-vấn'],
    problem:
      'Cho hai chuỗi s và t chỉ gồm chữ thường a–z. In true nếu t là anagram của s (cùng các ký tự với cùng số lần xuất hiện, chỉ khác thứ tự), ngược lại in false.',
    samples: [
      { input: 's = "anagram", t = "nagaram"', output: 'true' },
      { input: 's = "rat", t = "car"', output: 'false' },
    ],
    hint: 'Hai chuỗi là anagram khi và chỉ khi mỗi chữ cái xuất hiện số lần như nhau ở cả hai.',
    approach:
      'Khác độ dài thì trả false ngay. Dùng mảng int[26]: duyệt song song, tăng count cho ký tự của s và giảm cho ký tự của t. Cuối cùng mọi ô phải bằng 0. Cách sắp xếp hai chuỗi rồi so sánh cũng đúng nhưng tốn O(n log n). Nếu chuỗi có Unicode bất kỳ, thay mảng bằng HashMap.',
    code: `public class Main {
    static boolean isAnagram(String s, String t) {
        if (s.length() != t.length()) {
            return false;
        }
        int[] count = new int[26];
        for (int i = 0; i < s.length(); i++) {
            count[s.charAt(i) - 'a']++;
            count[t.charAt(i) - 'a']--;
        }
        for (int c : count) {
            if (c != 0) {
                return false;
            }
        }
        return true;
    }

    public static void main(String[] args) {
        System.out.println(isAnagram("anagram", "nagaram"));
        System.out.println(isAnagram("rat", "car"));
    }
}
`,
    complexity: 'Thời gian O(n), bộ nhớ O(1) (mảng cố định 26 phần tử).',
  },
  {
    id: 'fizzbuzz-streams',
    category: 'java',
    level: 'de',
    title: 'FizzBuzz bằng IntStream',
    summary: 'Bài khởi động quen thuộc, viết gọn trong một pipeline Stream.',
    tags: ['stream', 'vòng-lặp', 'phỏng-vấn'],
    problem:
      'Với mỗi số i từ 1 đến n: in "FizzBuzz" nếu i chia hết cho cả 3 và 5, "Fizz" nếu chỉ chia hết cho 3, "Buzz" nếu chỉ chia hết cho 5, ngược lại in chính số đó. Nối kết quả trên một dòng, cách nhau bởi dấu cách.',
    samples: [
      { input: 'n = 5', output: '1 2 Fizz 4 Buzz' },
      { input: 'n = 15', output: '1 2 Fizz 4 Buzz Fizz 7 8 Fizz Buzz 11 Fizz 13 14 FizzBuzz' },
    ],
    hint: 'Kiểm tra điều kiện "chia hết cho 15" trước tiên, nếu không nó sẽ bị nhánh "Fizz" bắt mất.',
    approach:
      'IntStream.rangeClosed(1, n) sinh dãy số, mapToObj đổi mỗi số thành chuỗi theo thứ tự kiểm tra 15 → 3 → 5 → số, rồi Collectors.joining(" ") nối lại. Thứ tự điều kiện là điểm hay bị sai nhất của bài này.',
    code: `import java.util.stream.Collectors;
import java.util.stream.IntStream;

public class Main {
    static String fizzBuzz(int n) {
        return IntStream.rangeClosed(1, n)
                .mapToObj(i -> i % 15 == 0 ? "FizzBuzz"
                        : i % 3 == 0 ? "Fizz"
                        : i % 5 == 0 ? "Buzz"
                        : String.valueOf(i))
                .collect(Collectors.joining(" "));
    }

    public static void main(String[] args) {
        System.out.println(fizzBuzz(5));
        System.out.println(fizzBuzz(15));
    }
}
`,
    complexity: 'Thời gian O(n), bộ nhớ O(n) cho chuỗi kết quả.',
  },
  {
    id: 'merge-intervals',
    category: 'java',
    level: 'vua',
    title: 'Gộp các khoảng chồng nhau',
    summary: 'Sắp xếp theo điểm đầu rồi quét một lượt để gộp.',
    tags: ['mảng', 'sắp-xếp', 'phỏng-vấn'],
    problem:
      'Cho danh sách khoảng [start, end]. Gộp mọi khoảng chồng lên nhau (kể cả chỉ chạm nhau ở đầu mút) và in danh sách khoảng kết quả theo thứ tự tăng dần.',
    samples: [
      { input: 'intervals = [[1,3], [2,6], [8,10], [15,18]]', output: '[[1, 6], [8, 10], [15, 18]]' },
      { input: 'intervals = [[1,4], [4,5]]', output: '[[1, 5]]' },
    ],
    hint: 'Sau khi sắp xếp theo start, một khoảng chỉ có thể chồng lên khoảng vừa gộp gần nhất.',
    approach:
      'Sắp xếp bản sao mảng theo start. Duyệt từng khoảng: nếu start của nó ≤ end của khoảng cuối trong kết quả thì nới end = max(hai end); ngược lại thêm khoảng mới. Dùng <= để [1,4] và [4,5] được gộp. Sắp xếp bản sao để không làm thay đổi mảng đầu vào của người gọi.',
    code: `import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;

public class Main {
    static int[][] merge(int[][] intervals) {
        int[][] sorted = intervals.clone();
        Arrays.sort(sorted, Comparator.comparingInt(a -> a[0]));
        List<int[]> result = new ArrayList<>();
        for (int[] cur : sorted) {
            int[] last = result.isEmpty() ? null : result.get(result.size() - 1);
            if (last != null && cur[0] <= last[1]) {
                last[1] = Math.max(last[1], cur[1]);
            } else {
                result.add(new int[] {cur[0], cur[1]});
            }
        }
        return result.toArray(new int[0][]);
    }

    public static void main(String[] args) {
        System.out.println(Arrays.deepToString(merge(new int[][] {{1, 3}, {2, 6}, {8, 10}, {15, 18}})));
        System.out.println(Arrays.deepToString(merge(new int[][] {{1, 4}, {4, 5}})));
    }
}
`,
    complexity: 'Thời gian O(n log n) do sắp xếp, bộ nhớ O(n).',
  },
  {
    id: 'top-k-frequent',
    category: 'java',
    level: 'vua',
    title: 'Top K phần tử xuất hiện nhiều nhất',
    summary: 'Đếm bằng HashMap, giữ k ứng viên trong min-heap PriorityQueue.',
    tags: ['hashmap', 'heap', 'phỏng-vấn'],
    problem:
      'Cho mảng số nguyên nums và số k. In k phần tử xuất hiện nhiều nhất, theo thứ tự tần suất giảm dần. Đề bảo đảm đáp án là duy nhất.',
    samples: [
      { input: 'nums = [1, 1, 1, 2, 2, 3], k = 2', output: '[1, 2]' },
      { input: 'nums = [4, 4, 5, 5, 5, 6, 6, 6, 6], k = 1', output: '[6]' },
    ],
    hint: 'Không cần sắp xếp toàn bộ: chỉ cần luôn giữ k phần tử "mạnh" nhất, và loại bỏ phần tử yếu nhất trong số đó khi vượt quá k.',
    approach:
      'Đếm tần suất bằng Map.merge. Đưa từng cặp (giá trị, tần suất) vào min-heap sắp theo tần suất; khi heap vượt k phần tử thì poll bỏ phần tử nhỏ nhất. Cuối cùng heap còn đúng k phần tử; lấy ra theo thứ tự tăng dần và chèn vào đầu danh sách để được thứ tự giảm dần. Có thể làm O(n) bằng bucket sort theo tần suất.',
    code: `import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.PriorityQueue;

public class Main {
    static List<Integer> topKFrequent(int[] nums, int k) {
        Map<Integer, Integer> freq = new HashMap<>();
        for (int x : nums) {
            freq.merge(x, 1, Integer::sum);
        }
        // Min-heap theo tần suất: đỉnh là phần tử "yếu" nhất trong k phần tử đang giữ.
        PriorityQueue<Map.Entry<Integer, Integer>> heap =
                new PriorityQueue<>((a, b) -> a.getValue() - b.getValue());
        for (Map.Entry<Integer, Integer> e : freq.entrySet()) {
            heap.offer(e);
            if (heap.size() > k) {
                heap.poll();
            }
        }
        List<Integer> result = new ArrayList<>();
        while (!heap.isEmpty()) {
            result.add(0, heap.poll().getKey());
        }
        return result;
    }

    public static void main(String[] args) {
        System.out.println(topKFrequent(new int[] {1, 1, 1, 2, 2, 3}, 2));
        System.out.println(topKFrequent(new int[] {4, 4, 5, 5, 5, 6, 6, 6, 6}, 1));
    }
}
`,
    complexity: 'Thời gian O(n log k), bộ nhớ O(n) cho bảng đếm.',
  },
  {
    id: 'dijkstra-shortest-path',
    category: 'java',
    level: 'kho',
    title: 'Đường đi ngắn nhất với Dijkstra',
    summary: 'Tìm khoảng cách ngắn nhất từ một đỉnh trên đồ thị trọng số không âm bằng PriorityQueue.',
    tags: ['đồ-thị', 'heap', 'thuật-toán'],
    problem:
      'Cho đồ thị có hướng n đỉnh (0..n-1) với danh sách cạnh [u, v, w], trọng số w không âm, và đỉnh nguồn source. In mảng khoảng cách ngắn nhất từ source tới mọi đỉnh; đỉnh không tới được in -1.',
    samples: [
      { input: 'n = 4, edges = [[0,1,4], [0,2,1], [2,1,2], [1,3,1], [2,3,5]], source = 0', output: '[0, 3, 1, 4]' },
      { input: 'n = 3, edges = [[0,1,7]], source = 0', output: '[0, 7, -1]' },
    ],
    hint: 'Luôn mở rộng đỉnh đang có khoảng cách tạm nhỏ nhất — với trọng số không âm, khoảng cách đó đã là cuối cùng.',
    approach:
      'Xây danh sách kề. dist[] khởi tạo vô cùng, dist[source] = 0. Dùng PriorityQueue chứa cặp (đỉnh, khoảng cách), lấy ra cặp nhỏ nhất; nếu khoảng cách trong cặp lớn hơn dist hiện tại thì đó là bản ghi cũ, bỏ qua (thay cho thao tác decrease-key mà PriorityQueue không có). Với mỗi cạnh u→v, nếu dist[u] + w < dist[v] thì cập nhật và đẩy cặp mới vào heap. Dùng long để tránh tràn số khi cộng. Dijkstra sai với cạnh âm — khi đó dùng Bellman-Ford.',
    code: `import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.PriorityQueue;

public class Main {
    static long[] dijkstra(int n, int[][] edges, int source) {
        List<List<int[]>> graph = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            graph.add(new ArrayList<>());
        }
        for (int[] e : edges) {
            graph.get(e[0]).add(new int[] {e[1], e[2]});
        }
        long[] dist = new long[n];
        Arrays.fill(dist, Long.MAX_VALUE);
        dist[source] = 0;
        PriorityQueue<long[]> pq = new PriorityQueue<>((a, b) -> Long.compare(a[1], b[1]));
        pq.offer(new long[] {source, 0});
        while (!pq.isEmpty()) {
            long[] top = pq.poll();
            int u = (int) top[0];
            if (top[1] > dist[u]) {
                continue; // bản ghi cũ, đã có đường ngắn hơn
            }
            for (int[] e : graph.get(u)) {
                long nd = dist[u] + e[1];
                if (nd < dist[e[0]]) {
                    dist[e[0]] = nd;
                    pq.offer(new long[] {e[0], nd});
                }
            }
        }
        for (int i = 0; i < n; i++) {
            if (dist[i] == Long.MAX_VALUE) {
                dist[i] = -1;
            }
        }
        return dist;
    }

    public static void main(String[] args) {
        int[][] edges = {{0, 1, 4}, {0, 2, 1}, {2, 1, 2}, {1, 3, 1}, {2, 3, 5}};
        System.out.println(Arrays.toString(dijkstra(4, edges, 0)));
        System.out.println(Arrays.toString(dijkstra(3, new int[][] {{0, 1, 7}}, 0)));
    }
}
`,
    complexity: 'Thời gian O((V + E) log E), bộ nhớ O(V + E).',
  },
];
