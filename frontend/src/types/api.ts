export interface ApiError {
  field: string;
  code: string;
  message: string;
}

export interface ApiResponse<T> {
  statusCode: number;
  message: string;
  data: T | null;
  errors: ApiError[] | null;
  success: boolean;
}

/** One page of a server-paged list. Mirrors IPagedList<T> on the server. */
export interface PagedList<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
}
