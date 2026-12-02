import { Navigate } from "react-router-dom";

/** /book sem loja: abre o book da loja selecionada no login. */
const BookAtalho = () => {
  const id = sessionStorage.getItem("selectedStoreId");
  return <Navigate to={id ? `/book/${id}` : "/dashboard"} replace />;
};

export default BookAtalho;
