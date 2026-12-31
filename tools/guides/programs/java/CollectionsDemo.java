import java.util.*;

public class CollectionsDemo {
    public static void main(String[] args) {
        List<String> names = new ArrayList<>(List.of("Ravi", "Asha", "Ravi", "Meena"));
        Set<String> unique = new TreeSet<>(names);
        Map<String, Integer> visits = new LinkedHashMap<>();
        for (String name : names) visits.merge(name, 1, Integer::sum);

        System.out.println("List (keeps duplicates): " + names);
        System.out.println("TreeSet (unique, sorted): " + unique);
        System.out.println("Map (name to count): " + visits);
    }
}
