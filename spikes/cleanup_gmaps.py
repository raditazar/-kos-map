from backend import db
from backend.scrapers.gmaps import _tiles

con = db.connect()
n = con.execute("DELETE FROM kos WHERE name LIKE '%tidak dapat terhubung%'").rowcount
con.commit()
print("deleted", n)
print("tiles 1000m:", len(_tiles(-6.2088638, 106.8214953, 1000)), "600m:", len(_tiles(-6.2, 106.8, 600)))
