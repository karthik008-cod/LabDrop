SELECT MAX(marks) AS second_highest
FROM student
WHERE marks < (SELECT MAX(marks) FROM student);
