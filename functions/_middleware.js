// Replaces the security-upgrade file that blocked .csv downloads. It now lets every request through unchanged.
export const onRequest = ({ next }) => next();
