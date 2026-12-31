SELECT d.dept_name, s.name
FROM department d
LEFT JOIN student s ON s.dept_id = d.dept_id
ORDER BY d.dept_id, s.name;
