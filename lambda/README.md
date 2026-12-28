# S3 upload validation Lambda

See the AWS Lambda configuration section of the project's README. Deploy `index.cjs` with handler `index.handler`, an S3 ObjectCreated trigger and the scoped S3 permissions described there. `s3-cors.json` is a sample bucket CORS configuration for the local demo. The Lambda sets an upload-status tag based on metadata and size; it is not a malware scanner.
