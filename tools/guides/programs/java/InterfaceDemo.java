interface Printable { void print(); }

interface Storable {
    void save();
    default void backup() { System.out.println("Backup: using the default method"); }
}

class Report implements Printable, Storable {
    public void print() { System.out.println("Report printed"); }
    public void save()  { System.out.println("Report saved"); }
}

public class InterfaceDemo {
    public static void main(String[] args) {
        Report report = new Report();
        report.print();
        report.save();
        report.backup();
        System.out.println("Is Printable: " + (report instanceof Printable));
    }
}
