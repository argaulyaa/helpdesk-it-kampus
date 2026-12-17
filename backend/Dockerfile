FROM python:3.12-slim

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY app.py auth.py db.py ./

EXPOSE 5000

# Hostname container otomatis dipakai sebagai X-Handled-By (lihat app.py).
CMD ["python", "app.py"]
