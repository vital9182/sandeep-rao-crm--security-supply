-- "Converted" (customers converted) is a different number from "orders" (orders taken) in the daily sales report.
alter table sales_reports add column if not exists converted integer;
