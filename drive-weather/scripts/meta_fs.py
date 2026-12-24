import pyarrow.fs as fs,os
def FS(): return fs.S3FileSystem(anonymous=True,region="us-west-2",proxy_options=os.environ["HTTPS_PROXY"],tls_ca_file_path="/root/.ccr/ca-bundle.crt")
