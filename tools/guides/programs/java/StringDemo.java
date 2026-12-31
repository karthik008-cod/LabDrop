public class StringDemo {
    public static void main(String[] args) {
        String a = "lab", b = "lab", c = new String("lab");
        System.out.println("a == b      : " + (a == b));
        System.out.println("a == c      : " + (a == c));
        System.out.println("a.equals(c) : " + a.equals(c));

        StringBuilder sb = new StringBuilder("level");
        System.out.println("Palindrome  : " + sb.reverse().toString().equals("level"));
    }
}
